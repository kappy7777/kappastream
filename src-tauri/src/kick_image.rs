//! Kick images that the page must not load itself.
//!
//! Stream and video previews and chat level badges sit on hosts that set tracking
//! cookies with every image. They are fetched here, by a client that keeps no
//! cookies, and served under the `kickimg` scheme. Profile pictures, emotes
//! and clip previews come from plain file hosts and need none of this.
//!
//!   kickimg://localhost/thumbnail/<channel id>
//!   kickimg://localhost/video/<uuid>/<frame ms>/<access token>
//!   kickimg://localhost/badge/<file name>

use std::borrow::Cow;
use std::sync::OnceLock;
use std::time::Duration;

use tauri::http::{Response, StatusCode};
use tauri::Manager;
use tokio::sync::Semaphore;

use crate::kick::KickClient;

const TIMEOUT: Duration = Duration::from_secs(15);
const MAX_IMAGE_BYTES: usize = 4 * 1024 * 1024;
/// A browse page asks for up to a hundred previews at once.
const MAX_PARALLEL: usize = 8;

#[derive(Debug, PartialEq, Eq)]
enum Image {
    Thumbnail(u64),
    /// A past broadcast's preview; the token is part of its address.
    Video {
        uuid: String,
        frame: u64,
        token: String,
    },
    Badge(String),
}

impl Image {
    /// Read the request. Windows (WebView2) sends `http://kickimg.localhost/…`.
    /// A query string only serves to get past the page's image cache.
    fn parse(uri: &str) -> Option<Self> {
        let path = uri
            .strip_prefix("kickimg://localhost/")
            .or_else(|| uri.strip_prefix("http://kickimg.localhost/"))?;
        let (kind, name) = path.split('?').next()?.split_once('/')?;
        match kind {
            "thumbnail" if name.bytes().all(|b| b.is_ascii_digit()) => {
                name.parse().ok().map(Self::Thumbnail)
            }
            "video" => {
                let mut parts = name.split('/');
                let (uuid, frame, token) = (parts.next()?, parts.next()?, parts.next()?);
                let valid = parts.next().is_none()
                    && crate::kick::is_uuid(uuid)
                    && frame.bytes().all(|b| b.is_ascii_digit())
                    && is_token(token);
                valid.then_some(())?;
                Some(Self::Video {
                    uuid: uuid.to_string(),
                    frame: frame.parse().ok()?,
                    token: token.to_string(),
                })
            }
            "badge" if is_badge_file(name) => Some(Self::Badge(name.to_string())),
            _ => None,
        }
    }

    fn url(&self) -> String {
        match self {
            Self::Thumbnail(id) => {
                format!("https://web.kick.com/api/v1/channels/{id}/thumbnail.jpeg?height=360")
            }
            Self::Video { uuid, frame, token } => format!(
                "https://web.kick.com/api/v1/videos/{uuid}/thumbnails/{frame}.jpeg?cwt={token}"
            ),
            Self::Badge(file) => format!("https://ext.cdn.kick.com/chat/badges/{file}"),
        }
    }

    fn cache_control(&self) -> &'static str {
        match self {
            Self::Thumbnail(_) => "max-age=60",
            Self::Video { .. } | Self::Badge(_) => "max-age=86400",
        }
    }
}

/// Unpadded URL-safe base64.
fn is_token(token: &str) -> bool {
    (1..=1_000).contains(&token.len())
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn is_badge_file(name: &str) -> bool {
    let Some((stem, extension)) = name.split_once('.') else {
        return false;
    };
    (1..=80).contains(&stem.len())
        && stem
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        && matches!(extension, "png" | "webp" | "gif")
}

/// Bitmaps only: an SVG is a document.
fn image_type(content_type: &str) -> Option<&'static str> {
    [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/avif",
    ]
    .into_iter()
    .find(|known| {
        content_type
            .split(';')
            .next()
            .is_some_and(|base| base.trim().eq_ignore_ascii_case(known))
    })
}

async fn fetch(client: &reqwest::Client, image: &Image) -> Option<(&'static str, Vec<u8>)> {
    static SLOTS: OnceLock<Semaphore> = OnceLock::new();
    let _slot = SLOTS
        .get_or_init(|| Semaphore::new(MAX_PARALLEL))
        .acquire()
        .await
        .ok()?;
    let response = client
        .get(image.url())
        .timeout(TIMEOUT)
        .header("accept", "image/avif,image/webp,image/*,*/*;q=0.8")
        .send()
        .await
        .ok()?;
    if response.status() != reqwest::StatusCode::OK {
        return None;
    }
    let kind = image_type(response.headers().get("content-type")?.to_str().ok()?)?;
    let body = crate::kick::read_capped(response, MAX_IMAGE_BYTES)
        .await
        .ok()?;
    Some((kind, body))
}

fn respond(
    status: StatusCode,
    image: Option<(&Image, &str, Vec<u8>)>,
) -> Response<Cow<'static, [u8]>> {
    let mut builder = crate::vod_proxy::inert(Response::builder().status(status));
    let body = match image {
        Some((image, kind, body)) => {
            builder = builder
                .header("content-type", kind)
                .header("cache-control", image.cache_control());
            body
        }
        None => Vec::new(),
    };
    builder.body(Cow::from(body)).expect("static headers")
}

pub fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.register_asynchronous_uri_scheme_protocol("kickimg", |ctx, request, responder| {
        let Some(image) = Image::parse(&request.uri().to_string()) else {
            responder.respond(respond(StatusCode::FORBIDDEN, None));
            return;
        };
        let client = ctx.app_handle().state::<KickClient>().api.clone();
        tauri::async_runtime::spawn(async move {
            responder.respond(match fetch(&client, &image).await {
                Some((kind, body)) => respond(StatusCode::OK, Some((&image, kind, body))),
                None => respond(StatusCode::BAD_GATEWAY, None),
            });
        });
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_scheme_forms_name_the_same_image() {
        for uri in [
            "kickimg://localhost/thumbnail/57035257",
            "http://kickimg.localhost/thumbnail/57035257?t=12",
        ] {
            assert_eq!(
                Image::parse(uri).map(|i| i.url()).as_deref(),
                Some("https://web.kick.com/api/v1/channels/57035257/thumbnail.jpeg?height=360")
            );
        }
        assert_eq!(
            Image::parse("kickimg://localhost/badge/34_019f35ce-472b.png")
                .map(|i| i.url())
                .as_deref(),
            Some("https://ext.cdn.kick.com/chat/badges/34_019f35ce-472b.png")
        );
    }

    #[test]
    fn a_video_preview_keeps_its_token() {
        let uuid = "01a28a35-7568-7db0-93c8-944913ed3198";
        assert_eq!(
            Image::parse(&format!(
                "kickimg://localhost/video/{uuid}/11805000/0oRD-_x"
            ))
            .map(|i| i.url()),
            Some(format!(
                "https://web.kick.com/api/v1/videos/{uuid}/thumbnails/11805000.jpeg?cwt=0oRD-_x"
            ))
        );
        for rest in ["", "/1", "/1/", "/1/a&b", "/1/a/b", "/x/a", "//a"] {
            let uri = format!("kickimg://localhost/video/{uuid}{rest}");
            assert_eq!(Image::parse(&uri), None, "{uri}");
        }
    }

    #[test]
    fn nothing_else_is_fetched() {
        for uri in [
            "kickimg://localhost/",
            "kickimg://localhost/thumbnail/",
            "kickimg://localhost/thumbnail/1/../2",
            "kickimg://localhost/thumbnail/99999999999999999999999",
            "kickimg://localhost/badge/../x.png",
            "kickimg://localhost/badge/a.svg",
            "kickimg://localhost/badge/a.png.html",
            "kickimg://localhost/badge/a%2Fb.png",
            "kickimg://localhost/example.com/a.png",
            "kickimg://other/thumbnail/1",
            "https://kickimg.localhost/thumbnail/1",
        ] {
            assert_eq!(Image::parse(uri), None, "{uri}");
        }
    }

    #[test]
    fn only_bitmaps_pass() {
        assert_eq!(image_type("image/jpeg; x=y"), Some("image/jpeg"));
        for refused in ["image/svg+xml", "text/html", "application/json", ""] {
            assert_eq!(image_type(refused), None, "{refused}");
        }
    }
}
