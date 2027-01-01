//! Kick's drawings of its standard chat badges (moderator, VIP, gift tiers, …).
//!
//! A message names such a badge only by its kind, and no Kick route has the
//! pictures: they are part of the website's code. So that code is searched for
//! them, as text and never executed. A drawing is handed on only if it is
//! nothing but shapes, so it cannot hold script or load anything.

use std::collections::BTreeMap;
use std::time::Duration;

use futures_util::{stream, StreamExt};
use serde::Serialize;

use super::client;

const PAGE: &str = "https://kick.com/browse";
const CODE_HOST: &str = "https://assets.kick.com";
const CODE_PATH: &str = "/main/_next/static/chunks/";

const TIMEOUT: Duration = Duration::from_secs(20);
const PARALLEL: usize = 4;
/// The page names about a hundred files, the largest around a megabyte.
const MAX_FILES: usize = 400;
const MAX_FILE_BYTES: usize = 4 * 1024 * 1024;
/// The founder badge contains a bitmap and has 68 KB, the others 2 at most.
const MAX_DRAWING_BYTES: usize = 128 * 1024;

/// Name in Kick's code, and the badge's kind in a message.
const BADGES: [(&str, &str); 10] = [
    ("HostBadge", "broadcaster"),
    ("ModeratorBadge", "moderator"),
    ("VIPBadge", "vip"),
    ("OGBadge", "og"),
    ("FounderBadge", "founder"),
    ("SubscriberBadge", "subscriber"),
    ("VerifiedBadge", "verified"),
    ("StaffBadge", "staff"),
    ("SidekickBadge", "sidekick"),
    ("BotBadge", "bot"),
];
/// The gifter badge changes with the number of gifts: `Gift1`, `Gift5`, …
const GIFT_TIERS: [u16; 28] = [
    1, 5, 10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800,
    850, 900, 950, 1000, 2000, 3000, 4000, 5000,
];
const ALL: usize = BADGES.len() + GIFT_TIERS.len();

fn kind_of(name: &str) -> Option<String> {
    if let Some((_, kind)) = BADGES.iter().find(|(known, _)| *known == name) {
        return Some((*kind).to_string());
    }
    let tier = name.strip_prefix("Gift")?;
    GIFT_TIERS
        .iter()
        .any(|known| known.to_string() == tier)
        .then(|| format!("sub_gifter-{tier}"))
}

// ---------------------------------------------------------------------------
// Reading the code
// ---------------------------------------------------------------------------

/// The code files a page names, each once.
fn code_files(page: &str) -> Vec<String> {
    let mut files: Vec<String> = Vec::new();
    for rest in page.split(CODE_PATH).skip(1) {
        let end = rest
            .bytes()
            .position(|b| !(b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.')))
            .unwrap_or(rest.len());
        let file = &rest[..end];
        if file.ends_with(".js") && !files.iter().any(|known| known == file) {
            files.push(file.to_string());
        }
    }
    files.truncate(MAX_FILES);
    files
}

/// The badges in a code file, written `{name:"…",viewBox:"…",body:'…'`, as
/// kind and SVG.
fn drawings(code: &str) -> impl Iterator<Item = (String, String)> + '_ {
    code.split("{name:\"").skip(1).filter_map(|rest| {
        let (name, rest) = rest.split_once("\",viewBox:\"")?;
        let kind = kind_of(name)?;
        let (view_box, rest) = rest.split_once("\",body:'")?;
        let (body, _) = rest.split_once('\'')?;
        let plain = view_box
            .bytes()
            .all(|b| b.is_ascii_digit() || matches!(b, b' ' | b'.' | b'-'))
            && body.len() <= MAX_DRAWING_BYTES
            && is_plain(body);
        plain.then(|| {
            let svg = format!(
                "<svg xmlns=\"http://www.w3.org/2000/svg\" \
                 xmlns:xlink=\"http://www.w3.org/1999/xlink\" viewBox=\"{view_box}\">{body}</svg>"
            );
            (kind, svg)
        })
    })
}

/// Whether the markup is nothing but shapes.
fn is_plain(body: &str) -> bool {
    let mut rest = body;
    while !rest.is_empty() {
        let Some((tag, after)) = rest.strip_prefix('<').and_then(|r| r.split_once('>')) else {
            return false;
        };
        if !is_plain_tag(tag) {
            return false;
        }
        rest = after;
    }
    !body.is_empty() && !body.contains('\\')
}

fn is_shape(tag: &str) -> bool {
    matches!(
        tag,
        "path"
            | "rect"
            | "circle"
            | "ellipse"
            | "polygon"
            | "g"
            | "defs"
            | "use"
            | "clipPath"
            | "mask"
            | "linearGradient"
            | "radialGradient"
            | "stop"
            | "image"
            | "pattern"
    )
}

/// A tag without its angle brackets.
fn is_plain_tag(tag: &str) -> bool {
    if let Some(name) = tag.strip_prefix('/') {
        return is_shape(name);
    }
    let tag = tag.strip_suffix('/').unwrap_or(tag);
    let (name, mut rest) = tag.split_once(' ').unwrap_or((tag, ""));
    if !is_shape(name) {
        return false;
    }
    loop {
        rest = rest.trim_start_matches(' ');
        if rest.is_empty() {
            return true;
        }
        let Some((key, after)) = rest.split_once("=\"") else {
            return false;
        };
        let Some((value, after)) = after.split_once('"') else {
            return false;
        };
        if !is_plain_attribute(key, value) {
            return false;
        }
        rest = after;
    }
}

fn is_plain_attribute(key: &str, value: &str) -> bool {
    if matches!(key, "href" | "xlink:href") {
        return is_local(value);
    }
    let known = matches!(
        key,
        "id" | "d"
            | "r"
            | "x"
            | "y"
            | "x1"
            | "x2"
            | "y1"
            | "y2"
            | "cx"
            | "cy"
            | "rx"
            | "ry"
            | "fx"
            | "fy"
            | "fr"
            | "width"
            | "height"
            | "points"
            | "viewBox"
            | "preserveAspectRatio"
            | "transform"
            | "fill"
            | "stroke"
            | "opacity"
            | "offset"
            | "mask"
            | "style"
            | "gradientUnits"
            | "gradientTransform"
            | "spreadMethod"
            | "clipPathUnits"
            | "maskUnits"
            | "patternUnits"
            | "patternContentUnits"
            | "patternTransform"
    ) || ["fill-", "stroke-", "stop-", "clip-", "mask-"]
        .iter()
        .any(|prefix| {
            key.strip_prefix(prefix).is_some_and(|rest| {
                !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')
            })
        });
    // No entity, no address, and every url() names a part of the same drawing.
    known
        && !value.contains(['&', '<'])
        && !value.contains("//")
        && value
            .to_ascii_lowercase()
            .split("url(")
            .skip(1)
            .all(|target| target.starts_with('#'))
}

/// A part of the same drawing, or a bitmap written out in place.
fn is_local(target: &str) -> bool {
    if let Some(id) = target.strip_prefix('#') {
        return !id.is_empty()
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'));
    }
    ["png", "jpeg", "webp"]
        .iter()
        .find_map(|kind| target.strip_prefix(&format!("data:image/{kind};base64,")))
        .is_some_and(|data| {
            !data.is_empty()
                && data
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
        })
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

#[derive(Serialize)]
pub struct BadgeArt {
    /// The code files the drawings are in. A file's name changes with its
    /// content. Empty unless every badge was found.
    files: Vec<String>,
    /// Badge kind → SVG.
    drawings: BTreeMap<String, String>,
}

async fn text(url: String) -> Result<String, String> {
    let request = client::lists().get(url).timeout(TIMEOUT);
    client::fetch_text(request, MAX_FILE_BYTES).await
}

/// Look for the drawings. `known` are the files of the last answer: while the
/// page still names all of them nothing has changed, and the answer is `None`.
#[tauri::command]
pub async fn kick_badge_art(known: Vec<String>) -> Result<Option<BadgeArt>, String> {
    let files = code_files(&text(PAGE.to_string()).await?);
    if files.is_empty() {
        return Err("no code files on the page".to_string());
    }
    if !known.is_empty() && known.iter().all(|file| files.contains(file)) {
        return Ok(None);
    }

    let mut art = BadgeArt {
        files: Vec::new(),
        drawings: BTreeMap::new(),
    };
    let mut failed = None;
    let mut answers = stream::iter(files)
        .map(|file| async move {
            let code = text(format!("{CODE_HOST}{CODE_PATH}{file}")).await;
            (file, code)
        })
        .buffer_unordered(PARALLEL);
    while let Some((file, code)) = answers.next().await {
        let found: Vec<_> = match &code {
            Ok(code) => drawings(code).collect(),
            Err(error) => {
                failed = Some(error.clone());
                continue;
            }
        };
        if !found.is_empty() {
            art.files.push(file);
            art.drawings.extend(found);
        }
        if art.drawings.len() == ALL {
            return Ok(Some(art));
        }
    }
    // A file that did not load may have had the rest.
    if let Some(error) = failed {
        return Err(error);
    }
    if art.drawings.is_empty() {
        return Err("no badges in the site's code".to_string());
    }
    art.files.clear();
    Ok(Some(art))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SHAPE: &str = r##"<path id="a" fill="url(#b)" d="M0 0h4z"/>"##;

    fn code(name: &str, view_box: &str, body: &str) -> String {
        format!(r#"x={{name:"{name}",viewBox:"{view_box}",body:'{body}',other:1}};"#)
    }

    #[test]
    fn a_page_names_its_code_files() {
        let page = r#"<script src="https://assets.kick.com/main/_next/static/chunks/0a-b_c.js" async>
            <link href="/main/_next/static/chunks/style.css"><script>["/main/_next/static/chunks/1.js",
            "/main/_next/static/chunks/0a-b_c.js","/main/_next/static/chunks/../x.js","/other/2.js"]"#;
        assert_eq!(code_files(page), ["0a-b_c.js", "1.js"]);
        assert!(code_files("<html>").is_empty());
    }

    #[test]
    fn badges_are_found_by_name() {
        let text = code("ModeratorBadge", "0 0 20 20", SHAPE)
            + &code("SomeIcon", "0 0 1 1", SHAPE)
            + &code("Gift25", "0 0 32.5 32", SHAPE)
            + &code("Gift26", "0 0 32 32", SHAPE)
            + r#"{name:"VIPBadge",label:"no drawing"}"#;
        let found: Vec<_> = drawings(&text).collect();
        let kinds: Vec<_> = found.iter().map(|(kind, _)| kind.as_str()).collect();
        assert_eq!(kinds, ["moderator", "sub_gifter-25"]);
        assert!(found[1]
            .1
            .starts_with("<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink="));
        assert!(found[1]
            .1
            .ends_with(&format!(" viewBox=\"0 0 32.5 32\">{SHAPE}</svg>")));
    }

    #[test]
    fn every_kind_has_one_name() {
        let mut kinds: Vec<_> = BADGES
            .iter()
            .map(|(name, _)| (*name).to_string())
            .chain(GIFT_TIERS.iter().map(|tier| format!("Gift{tier}")))
            .filter_map(|name| kind_of(&name))
            .collect();
        kinds.sort();
        kinds.dedup();
        assert_eq!(kinds.len(), ALL);
        for name in ["Gift", "Gift01", "Gift2", "moderator", ""] {
            assert_eq!(kind_of(name), None, "{name}");
        }
    }

    #[test]
    fn shapes_pass() {
        for body in [
            SHAPE,
            r##"<defs><linearGradient id="b" x1="1" gradientUnits="userSpaceOnUse"><stop offset=".5" stop-color="#fff"/></linearGradient></defs>"##,
            r##"<use xlink:href="#a" fill="url(#b)"/>"##,
            r#"<image width="2" height="2" xlink:href="data:image/png;base64,iVBO+/a="/>"#,
            r#"<path style="mix-blend-mode:screen" d="M0 0"/>"#,
        ] {
            assert!(is_plain(body), "{body}");
        }
    }

    #[test]
    fn anything_else_is_refused() {
        for body in [
            "",
            "text",
            "<path d=\"M0 0\"/>text",
            "<path d=\"M0 0\"",
            "<!-- x -->",
            "<script>alert(1)</script>",
            "<foreignObject/>",
            "<animate/>",
            "</svg>",
            "<style>*{}</style>",
            r#"<path onload="x()"/>"#,
            r#"<path ONLOAD="x()"/>"#,
            "<path d=M0/>",
            "<path hidden/>",
            "<path\td=\"M0 0\"/>",
            r#"<path d="M0 0&#x41;"/>"#,
            r#"<path fill="url(https://evil.example/a)"/>"#,
            r#"<path fill="URL( #a)"/>"#,
            r#"<path style="background:image-set('//evil.example/a')"/>"#,
            r#"<image href="https://evil.example/a.png"/>"#,
            r#"<image href="data:image/svg+xml;base64,AAAA"/>"#,
            r#"<use href="other.svg#a"/>"#,
            r#"<use href="javascript:alert(1)"/>"#,
            r#"<path d="M0 0\u0022"/>"#,
        ] {
            assert!(!is_plain(body), "{body}");
        }
        let odd_box = code("VIPBadge", "0 0 20 20 onload=", SHAPE);
        assert_eq!(drawings(&odd_box).count(), 0);
        let huge = format!(r#"<path d="{}"/>"#, "0".repeat(MAX_DRAWING_BYTES));
        assert_eq!(drawings(&code("VIPBadge", "0 0 1 1", &huge)).count(), 0);
    }
}
