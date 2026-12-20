//! The door for what brings a network stack of its own: the mpv engine and
//! streamlink. It listens on 127.0.0.1 and has two sides.
//!
//! **Video**, for mpv and for a plain `<video>`: `GET /<secret>/<host>/<path>`
//! is fetched by this app and passed on as it arrives. mpv never opens a
//! connection to the outside ([`mpv_options`] holds it to that), so it depends
//! neither on its own certificate check (off by default in older versions) nor
//! on which TLS library it was built with.
//!
//! **Tunnels**, for streamlink: `CONNECT <host>:443`. The encryption stays
//! between streamlink and the server; what is decided here is where it may
//! connect to and through which proxy.
//!
//! Other programs on this computer can reach the port too, so nothing happens
//! without a secret made up at every start, one for each side.

use std::convert::Infallible;
use std::net::Ipv4Addr;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use base64::prelude::{Engine, BASE64_STANDARD};
use bytes::Bytes;
use futures_util::{stream, StreamExt};
use http_body_util::combinators::UnsyncBoxBody;
use http_body_util::{BodyExt, Empty, Full, StreamBody};
use hyper::body::{Frame, Incoming};
use hyper::header::{self, HeaderMap, HeaderName, HeaderValue};
use hyper::service::service_fn;
use hyper::{Method, Request, Response, StatusCode, Uri};
use hyper_util::client::legacy::connect::proxy::{SocksV5, Tunnel};
use hyper_util::client::legacy::connect::HttpConnector;
use hyper_util::client::proxy::matcher::Intercept;
use hyper_util::rt::{TokioIo, TokioTimer};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Semaphore;
use tokio::time::timeout;
use tower_service::Service;
use url::Url;

use super::{client, hosts, media, playlist, proxy};

/// Four tiles, the player and their overlapping segment requests stay far
/// below this.
const MAX_CONNECTIONS: usize = 64;
const HEAD_TIMEOUT: Duration = Duration::from_secs(60);
const HEAD_MAX_BYTES: usize = 32 * 1024;
/// How long a server may stay silent before and within an answer.
const STALL_LIMIT: Duration = Duration::from_secs(30);

const TUNNEL_USER: &str = "streamlink";

type Body = UnsyncBoxBody<Bytes, Box<dyn std::error::Error + Send + Sync>>;

struct Gateway {
    port: u16,
    /// The first path segment of a video address.
    video: String,
    /// The password of the tunnels.
    streamlink: String,
}

fn secret() -> String {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).expect("random bytes from the system");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Compare without revealing through the time taken how much was right.
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0, |acc, (x, y)| acc | (x ^ y)) == 0
}

static GATEWAY: OnceLock<Arc<Gateway>> = OnceLock::new();

fn gateway() -> &'static Arc<Gateway> {
    GATEWAY.get_or_init(|| {
        let (gateway, listener) = Gateway::bind();
        tauri::async_runtime::spawn(gateway.clone().run(listener));
        gateway
    })
}

/// Where a page finds the gateway, for its content policy, and mpv its proxy.
#[cfg(any(mpv_engine, target_os = "linux"))]
pub(super) fn origin() -> String {
    format!("http://127.0.0.1:{}", gateway().port)
}

/// The address under which a player gets this video.
#[cfg(any(mpv_engine, target_os = "linux"))]
pub(crate) fn video_url(url: &Url) -> String {
    gateway().prefix() + &url[url::Position::BeforeHost..]
}

/// Keep mpv on the gateway, whatever it is told to open. An answer is video by
/// name only: it can as well be a list of links, and mpv would follow those
/// without asking here. A host in `no_proxy` would still be open to it, hence
/// [`super::prepare_env`]; on Windows FFmpeg has its own copy of the
/// environment and keeps to the exceptions the user has set.
#[cfg(mpv_engine)]
pub(crate) fn mpv_options() -> [(&'static str, String); 3] {
    [
        // Takes every http request, so one to another host is refused here.
        ("http-proxy", origin()),
        // Leaves out mpv's own readers of link lists, which accept any
        // protocol there is. FFmpeg reads HLS and MP4.
        ("demuxer", "lavf".into()),
        // FFmpeg in turn opens http alone: tcp is what carries it, crypto what
        // decrypts an encrypted segment.
        (
            "demuxer-lavf-o",
            "protocol_whitelist=[http,tcp,crypto]".into(),
        ),
    ]
}

/// Send everything streamlink fetches through the gateway. A proxy in
/// streamlink's own configuration still wins over this.
pub(crate) fn route_streamlink(cmd: &mut std::process::Command) {
    if proxy::for_host("twitch.tv").is_some_and(|proxy| !is_dialable(&proxy)) {
        // Better a streamlink without a host list than one past the proxy.
        proxy::pass_on(cmd);
        return;
    }
    let gateway = gateway();
    for name in ["ALL_PROXY", "NO_PROXY"] {
        cmd.env_remove(name).env_remove(name.to_lowercase());
    }
    let proxy = format!(
        "http://{TUNNEL_USER}:{}@127.0.0.1:{}",
        gateway.streamlink, gateway.port
    );
    for name in ["HTTP_PROXY", "HTTPS_PROXY"] {
        cmd.env(name, &proxy).env(name.to_lowercase(), &proxy);
    }
}

impl Gateway {
    fn bind() -> (Arc<Self>, std::net::TcpListener) {
        let listener = std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
            .and_then(|listener| {
                listener.set_nonblocking(true)?;
                Ok(listener)
            })
            .expect("a local port");
        let gateway = Self {
            port: listener.local_addr().expect("a bound address").port(),
            video: secret(),
            streamlink: secret(),
        };
        (Arc::new(gateway), listener)
    }

    fn prefix(&self) -> String {
        format!("http://127.0.0.1:{}/{}/", self.port, self.video)
    }

    async fn run(self: Arc<Self>, listener: std::net::TcpListener) {
        let listener = TcpListener::from_std(listener).expect("a listener");
        let slots = Arc::new(Semaphore::new(MAX_CONNECTIONS));
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                // Out of file handles, most likely. It passes.
                tokio::time::sleep(Duration::from_millis(100)).await;
                continue;
            };
            let Ok(slot) = slots.clone().try_acquire_owned() else {
                continue;
            };
            let gateway = self.clone();
            tauri::async_runtime::spawn(async move {
                let _slot = slot;
                let _ = stream.set_nodelay(true);
                let service = service_fn(|request| gateway.answer(request));
                let _ = hyper::server::conn::http1::Builder::new()
                    .timer(TokioTimer::new())
                    .header_read_timeout(HEAD_TIMEOUT)
                    .max_buf_size(HEAD_MAX_BYTES)
                    .serve_connection(TokioIo::new(stream), service)
                    .with_upgrades()
                    .await;
            });
        }
    }

    async fn answer(&self, request: Request<Incoming>) -> Result<Response<Body>, Infallible> {
        Ok(match *request.method() {
            Method::CONNECT => self.tunnel(request).await,
            Method::GET => self.video(&request).await,
            _ => empty(StatusCode::METHOD_NOT_ALLOWED),
        })
    }

    // -- Tunnels ------------------------------------------------------------

    fn may_tunnel(&self, headers: &HeaderMap) -> bool {
        let pair = format!("{TUNNEL_USER}:{}", self.streamlink);
        let expected = format!("Basic {}", BASE64_STANDARD.encode(pair));
        headers
            .get(header::PROXY_AUTHORIZATION)
            .is_some_and(|given| same(given.as_bytes(), expected.as_bytes()))
    }

    async fn tunnel(&self, request: Request<Incoming>) -> Response<Body> {
        if !self.may_tunnel(request.headers()) {
            return empty(StatusCode::PROXY_AUTHENTICATION_REQUIRED);
        }
        let Some(host) = tunnel_host(request.uri()) else {
            let host = request.uri().host().unwrap_or_default();
            eprintln!("[net] streamlink may not connect to {host}");
            return empty(StatusCode::FORBIDDEN);
        };
        let server = match dial(&host).await {
            Ok(server) => server,
            Err(error) => {
                eprintln!("[net] {host}: {error}");
                return empty(StatusCode::BAD_GATEWAY);
            }
        };
        tauri::async_runtime::spawn(async move {
            if let Ok(program) = hyper::upgrade::on(request).await {
                let mut program = TokioIo::new(program);
                let mut server = server.into_inner();
                let _ = tokio::io::copy_bidirectional(&mut program, &mut server).await;
            }
        });
        empty(StatusCode::OK)
    }

    // -- Video --------------------------------------------------------------

    /// The address behind a request, `None` for anything that did not come
    /// from [`video_url`].
    fn video_target(&self, uri: &Uri, headers: &HeaderMap) -> Option<Url> {
        // A site that points its own name at 127.0.0.1 sends that name. The one
        // in front of the path is there when mpv asks its proxy, which is us.
        let own = format!("127.0.0.1:{}", self.port);
        let asked = uri.authority().map_or(own.as_str(), |name| name.as_str());
        if asked != own || headers.get(header::HOST)?.as_bytes() != own.as_bytes() {
            return None;
        }
        let path = uri.path_and_query()?.as_str().strip_prefix('/')?;
        let (secret, rest) = path.split_once('/')?;
        if !same(secret.as_bytes(), self.video.as_bytes()) {
            return None;
        }
        media::target(rest)
    }

    async fn video(&self, request: &Request<Incoming>) -> Response<Body> {
        let Some(target) = self.video_target(request.uri(), request.headers()) else {
            return empty(StatusCode::FORBIDDEN);
        };
        let named_playlist = target.path().ends_with(".m3u8");
        let mut upstream = client::media().get(target.clone());
        if let Some(range) = request.headers().get(header::RANGE) {
            // A playlist is rewritten, which takes all of it.
            if !named_playlist {
                upstream = upstream.header(header::RANGE, range);
            }
        }
        let Ok(Ok(answer)) = timeout(STALL_LIMIT, upstream.send()).await else {
            return empty(StatusCode::BAD_GATEWAY);
        };
        let status = answer.status();
        let is_playlist = named_playlist
            || answer
                .headers()
                .get(header::CONTENT_TYPE)
                .is_some_and(|kind| playlist::is_type(kind.as_bytes()));
        if status.is_success() && is_playlist {
            let text = timeout(
                STALL_LIMIT,
                client::read_capped(answer, media::MAX_BODY_BYTES),
            )
            .await;
            let Ok(Ok(text)) = text else {
                return empty(StatusCode::BAD_GATEWAY);
            };
            let text = playlist::reroute(&String::from_utf8_lossy(&text), &target, &self.prefix());
            return media::inert(Response::builder())
                .header(header::CONTENT_TYPE, playlist::TYPE)
                .body(full(text.into()))
                .expect("static headers");
        }
        let mut response = media::inert(Response::builder().status(status));
        for name in [
            header::CONTENT_LENGTH,
            header::CONTENT_RANGE,
            header::ACCEPT_RANGES,
        ] {
            response = pass_on(response, answer.headers(), name);
        }
        response
            .header(
                header::CONTENT_TYPE,
                media::safe_content_type(answer.headers()),
            )
            .body(passed_through(answer))
            .unwrap_or_else(|_| empty(StatusCode::BAD_GATEWAY))
    }
}

fn pass_on(
    response: hyper::http::response::Builder,
    from: &HeaderMap,
    name: HeaderName,
) -> hyper::http::response::Builder {
    match from.get(&name) {
        Some(value) => response.header(name, HeaderValue::clone(value)),
        None => response,
    }
}

/// An answer without a body.
fn empty(status: StatusCode) -> Response<Body> {
    let body = Empty::new().map_err(|never| match never {}).boxed_unsync();
    let mut response = Response::new(body);
    *response.status_mut() = status;
    response
}

fn full(bytes: Bytes) -> Body {
    Full::new(bytes)
        .map_err(|never| match never {})
        .boxed_unsync()
}

/// The server's body, chunk by chunk and only as fast as it is read.
fn passed_through(answer: reqwest::Response) -> Body {
    let chunks = stream::try_unfold(answer.bytes_stream().boxed(), |mut chunks| async move {
        match timeout(STALL_LIMIT, chunks.next()).await {
            Ok(Some(chunk)) => Ok(Some((Frame::data(chunk?), chunks))),
            Ok(None) => Ok(None),
            Err(_) => Err("the server went silent".into()),
        }
    });
    BodyExt::boxed_unsync(StreamBody::new(chunks))
}

fn tunnel_host(uri: &Uri) -> Option<String> {
    let authority = uri.authority()?;
    // With userinfo the part before the port would not be the host.
    if authority.as_str().contains('@') || authority.port_u16() != Some(443) {
        return None;
    }
    let host = authority.host().to_ascii_lowercase();
    hosts::is_streamlink(&host).then_some(host)
}

fn is_dialable(proxy: &Intercept) -> bool {
    matches!(
        proxy.uri().scheme_str(),
        Some("http" | "socks5" | "socks5h")
    )
}

/// Connect the way the HTTP clients do, through the configured proxy if any.
async fn dial(host: &str) -> Result<TokioIo<TcpStream>, String> {
    let target: Uri = format!("https://{host}:443")
        .parse()
        .map_err(|_| "not a host")?;
    let mut direct = HttpConnector::new();
    direct.enforce_http(false);
    direct.set_connect_timeout(Some(client::CONNECT_TIMEOUT));
    let Some(proxy) = proxy::for_host(host) else {
        return direct.call(target).await.map_err(|e| e.to_string());
    };
    if !is_dialable(&proxy) {
        return Err("no way through a proxy of this kind".to_string());
    }
    let uri = proxy.uri().clone();
    let connecting = async {
        if uri.scheme_str() == Some("http") {
            let mut tunnel = Tunnel::new(uri, direct);
            if let Some(credentials) = proxy.basic_auth() {
                tunnel = tunnel.with_auth(credentials.clone());
            }
            return tunnel.call(target).await.map_err(|e| e.to_string());
        }
        let local_dns = uri.scheme_str() == Some("socks5");
        let mut socks = SocksV5::new(uri, direct).local_dns(local_dns);
        if let Some((user, password)) = proxy.raw_auth() {
            socks = socks.with_auth(user.to_string(), password.to_string());
        }
        socks.call(target).await.map_err(|e| e.to_string())
    };
    timeout(STALL_LIMIT, connecting)
        .await
        .map_err(|_| "the proxy did not answer".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use url::Position;

    /// Send `head` to a fresh gateway and return its status. `{port}`,
    /// `{video}` and `{tunnel}` stand for what a legitimate user knows.
    fn status_of(head: &str) -> String {
        tauri::async_runtime::block_on(async {
            let (gateway, listener) = Gateway::bind();
            let pair = format!("{TUNNEL_USER}:{}", gateway.streamlink);
            let head = head
                .replace("{port}", &gateway.port.to_string())
                .replace("{video}", &gateway.video)
                .replace("{tunnel}", &BASE64_STANDARD.encode(pair));
            let address = (Ipv4Addr::LOCALHOST, gateway.port);
            let running = tauri::async_runtime::spawn(gateway.run(listener));
            let mut stream = TcpStream::connect(address).await.unwrap();
            let request = format!("{head}\r\nConnection: close\r\n\r\n");
            stream.write_all(request.as_bytes()).await.unwrap();
            let mut answer = Vec::new();
            stream.read_to_end(&mut answer).await.unwrap();
            running.abort();
            let line = String::from_utf8_lossy(&answer);
            line.split(' ').nth(1).unwrap_or_default().to_string()
        })
    }

    #[test]
    fn video_needs_the_secret_and_the_right_name() {
        let host = "Host: 127.0.0.1:{port}";
        for (path, host) in [
            ("/x/video-edge.ttvnw.net/a.ts", host),
            ("/video-edge.ttvnw.net/a.ts", host),
            ("/", host),
            // The right secret, but not for any host.
            ("/{video}/evil.example/a.ts", host),
            ("/{video}/user@video-edge.ttvnw.net/a.ts", host),
            ("/{video}/video-edge.ttvnw.net:8443/a.ts", host),
            ("/{video}/", host),
            ("/{video}", host),
            // A site that resolves to this computer.
            ("/{video}/video-edge.ttvnw.net/a.ts", "Host: evil.example"),
            (
                "http://evil.example/{video}/video-edge.ttvnw.net/a.ts",
                host,
            ),
            // What mpv sends its proxy for a link to another host.
            ("http://evil.example/a.ts", "Host: evil.example"),
        ] {
            let head = format!("GET {path} HTTP/1.1\r\n{host}");
            assert_eq!(status_of(&head), "403", "{head}");
        }
        for method in ["POST", "PUT", "OPTIONS"] {
            let head = format!("{method} /{{video}}/video-edge.ttvnw.net/a.ts HTTP/1.1\r\n{host}");
            assert_eq!(status_of(&head), "405", "{head}");
        }
    }

    #[test]
    fn a_tunnel_needs_the_password_and_a_known_host() {
        let auth = "Proxy-Authorization: Basic {tunnel}";
        for (target, auth, status) in [
            ("gql.twitch.tv:443", "X: y", "407"),
            (
                "gql.twitch.tv:443",
                "Proxy-Authorization: Basic eDp5",
                "407",
            ),
            ("evil.example:443", auth, "403"),
            ("gql.twitch.tv:80", auth, "403"),
            ("127.0.0.1:443", auth, "403"),
            ("localhost:443", auth, "403"),
        ] {
            let head = format!("CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n{auth}");
            assert_eq!(status_of(&head), status, "{head}");
        }
    }

    /// On a made-up KDE desktop whose proxy is a socket of this test.
    #[cfg(target_os = "linux")]
    #[test]
    fn clients_and_tunnels_take_the_proxy_of_the_desktop() {
        use std::io::Read;

        let test = "net::gateway::tests::clients_and_tunnels_take_the_proxy_of_the_desktop";
        let config = std::env::temp_dir().join(format!("kappastream-{}", secret()));
        let env = [
            ("KDE_FULL_SESSION", "true"),
            ("XDG_CURRENT_DESKTOP", "KDE"),
            ("XDG_CONFIG_HOME", config.to_str().unwrap()),
        ];
        if !crate::net::tests::in_own_env(test, &env) {
            std::fs::remove_dir_all(config).unwrap();
            return;
        }

        let listener = std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let config = std::path::PathBuf::from(std::env::var_os("XDG_CONFIG_HOME").unwrap());
        std::fs::create_dir(&config).unwrap();
        let settings = format!(
            "[Proxy Settings]\nProxyType=1\nhttpsProxy=http://127.0.0.1 {port}\nNoProxyFor=.live-video.net\n"
        );
        std::fs::write(config.join("kioslaverc"), settings).unwrap();
        let Some(proxy) = proxy::for_host("gql.twitch.tv") else {
            // This machine's GIO has no module that reads KDE's settings.
            return;
        };
        assert_eq!(proxy.uri(), &*format!("http://127.0.0.1:{port}/"));
        assert!(proxy::for_host("video.live-video.net").is_none());

        // It writes down what it is asked for and hangs up.
        let (tell, asked) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                let mut head = [0; 1024];
                let read = stream.read(&mut head).unwrap_or(0);
                let head = String::from_utf8_lossy(&head[..read]);
                let _ = tell.send(head.lines().next().unwrap_or_default().to_string());
            }
        });
        let asked = || asked.recv_timeout(Duration::from_secs(10)).unwrap();

        let request = client::twitch().get("https://gql.twitch.tv/").send();
        assert!(tauri::async_runtime::block_on(request).is_err());
        assert_eq!(asked(), "CONNECT gql.twitch.tv:443 HTTP/1.1");

        let target = "usher.ttvnw.net:443";
        let auth = "Proxy-Authorization: Basic {tunnel}";
        let head = format!("CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n{auth}");
        assert_eq!(status_of(&head), "502");
        assert_eq!(asked(), "CONNECT usher.ttvnw.net:443 HTTP/1.1");

        let mut player = std::process::Command::new("true");
        proxy::pass_on(&mut player);
        let given = player.get_envs().find(|(name, _)| *name == "HTTPS_PROXY");
        assert_eq!(
            given.unwrap().1.unwrap(),
            &*format!("http://127.0.0.1:{port}")
        );

        // One from the environment wins.
        std::env::set_var("all_proxy", "http://127.0.0.2:1");
        let proxy = proxy::for_host("gql.twitch.tv").unwrap();
        assert_eq!(proxy.uri(), "http://127.0.0.2:1/");
    }

    #[test]
    fn a_video_address_leads_back_to_its_source() {
        let (gateway, _listener) = Gateway::bind();
        let source = "https://video-edge.ttvnw.net/v1/a%20b.ts?sig=1&t=https://x";
        let url: Url = source.parse().unwrap();
        let address = gateway.prefix() + &url[Position::BeforeHost..];
        let uri: Uri = address.parse().unwrap();
        let path: Uri = uri.path_and_query().unwrap().as_str().parse().unwrap();
        let mut headers = HeaderMap::new();
        headers.insert(
            header::HOST,
            uri.authority().unwrap().as_str().parse().unwrap(),
        );
        for form in [path, uri] {
            assert_eq!(gateway.video_target(&form, &headers).as_ref(), Some(&url));
        }
    }

    /// Serves the `lists` as `/0.m3u8`, `/1.m3u8` and so on and refuses all
    /// else, as the gateway does.
    #[cfg(all(mpv_engine, target_os = "linux"))]
    fn serve(lists: Vec<String>) -> String {
        use std::io::{Read, Write};

        let listener = std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                let mut head = [0; 2048];
                let read = stream.read(&mut head).unwrap_or(0);
                let head = String::from_utf8_lossy(&head[..read]);
                let asked = |i: usize| head.contains(&format!("/{i}.m3u8 HTTP"));
                let list = (0..lists.len()).find(|&i| asked(i)).map(|i| &lists[i]);
                let (status, body) = list.map_or((403, ""), |list| (200, list));
                let length = body.len();
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status} -\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n{body}"
                );
            }
        });
        origin
    }

    /// Have a real mpv open all of them.
    #[cfg(all(mpv_engine, target_os = "linux"))]
    fn open_lists(origin: &str, count: usize, options: &[(&str, String)]) {
        use libmpv2::{events::Event, Mpv};

        let mpv = Mpv::with_initializer(|init| {
            init.set_property("vo", "null")?;
            init.set_property("ao", "null")?;
            // As the engine has it. The hook would ask yt-dlp about each link.
            let _ = init.set_property("ytdl", false);
            for (name, value) in options {
                init.set_property(name, value.as_str())?;
            }
            Ok(())
        })
        .unwrap();
        for i in 0..count {
            let address = format!("{origin}/{i}.m3u8");
            mpv.command("loadfile", &[&address, "replace"]).unwrap();
            let start = std::time::Instant::now();
            let mut ended = false;
            while !ended || !mpv.get_property::<bool>("idle-active").unwrap_or(false) {
                assert!(start.elapsed() < Duration::from_secs(30), "list {i}");
                let event = mpv.wait_event(0.05);
                ended |= matches!(event, Some(Ok(Event::EndFile(_)) | Err(_)));
            }
        }
    }

    #[cfg(all(mpv_engine, target_os = "linux"))]
    #[test]
    fn a_list_of_links_leads_mpv_nowhere() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        // A second loopback address, which no proxy exception is likely to name.
        let outside = std::net::TcpListener::bind("127.0.0.2:0").unwrap();
        let there = outside.local_addr().unwrap();
        static CONTACTS: AtomicUsize = AtomicUsize::new(0);
        std::thread::spawn(move || {
            for _ in outside.incoming() {
                CONTACTS.fetch_add(1, Ordering::SeqCst);
            }
        });
        let contacts = || {
            std::thread::sleep(Duration::from_millis(100));
            CONTACTS.load(Ordering::SeqCst)
        };

        let mut lists = Vec::new();
        for protocol in [
            "http",
            "https",
            "httpproxy",
            "tcp",
            "rtmp",
            "rtsp",
            "gopher",
        ] {
            let link = format!("{protocol}://{there}/1.ts");
            lists.push(format!("#EXTM3U\n{link}\n"));
            lists.push(format!(
                "#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:1,\n{link}\n#EXT-X-ENDLIST\n"
            ));
        }
        let count = lists.len();
        let origin = serve(lists);
        let mut options = mpv_options();
        options[0].1 = origin.clone();
        open_lists(&origin, count, &options);
        assert_eq!(contacts(), 0);
        // The proxy alone is not enough, which also shows that a contact is seen.
        open_lists(&origin, count, &options[..1]);
        assert!(contacts() > 0);
    }

    #[test]
    fn secrets_differ_and_compare_exactly() {
        let (a, b) = (secret(), secret());
        assert!(a.len() == 48 && a != b);
        assert!(same(a.as_bytes(), a.as_bytes()));
        assert!(!same(a.as_bytes(), &a.as_bytes()[1..]) && !same(b"", a.as_bytes()));
    }
}
