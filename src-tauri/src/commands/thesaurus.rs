use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Seek, SeekFrom, Write};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const REPO_RAW: &str = "https://raw.githubusercontent.com/LibreOffice/dictionaries/master";

fn source_for(lang: &str) -> Option<(&'static str, u32)> {
    Some(match lang {
        "en" => ("en/th_en_US_v2.dat", 18),
        "ru" => ("ru_RU/th_ru_RU_M_aot_and_v2.dat", 3),
        "de" => ("de/th_de_DE_v2.dat", 31),
        "fr" => ("fr_FR/dictionaries/thes_fr.dat", 5),
        "es" => ("es/th_es_v2.dat", 3),
        "it" => ("it_IT/th_it_IT_v2.dat", 2),
        "pt" => ("pt_PT/th_pt_PT.dat", 3),
        "pl" => ("pl_PL/th_pl_PL_v2.dat", 3),
        "uk" => ("uk_UA/th_uk_UA.dat", 1),
        "cs" => ("cs_CZ/thes_cs_CZ.dat", 4),
        "sk" => ("sk_SK/th_sk_SK_v2.dat", 1),
        "hu" => ("hu_HU/th_hu_HU_v2.dat", 2),
        "ro" => ("ro/th_ro_RO_v2.dat", 3),
        "bg" => ("bg_BG/th_bg_BG_v2.dat", 5),
        "da" => ("da_DK/th_da_DK.dat", 4),
        "sv" => ("sv_SE/th_sv_SE.dat", 1),
        "id" => ("id/th_id_ID_v2.dat", 2),
        "ar" => ("ar/th_ar.dat", 1),
        "th" => ("th_TH/th_th_TH_v2.dat", 1),
        _ => return None,
    })
}

fn base_lang(lang: &str) -> String {
    lang.split(['-', '_']).next().unwrap_or(lang).to_lowercase()
}

fn thesaurus_path(app: &AppHandle, lang: &str) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("thesaurus").join(format!("{lang}.dat")))
        .map_err(|e| format!("Failed to resolve data directory: {e}"))
}

const SUFFIX_RULES: &[(&str, &str)] = &[
    ("ies", "y"),
    ("es", ""),
    ("s", ""),
    ("ied", "y"),
    ("ed", ""),
    ("ed", "e"),
    ("ing", ""),
    ("ing", "e"),
    ("'s", ""),
    ("ого", "ый"),
    ("ого", "ой"),
    ("его", "ий"),
    ("ому", "ый"),
    ("ему", "ий"),
    ("ыми", "ый"),
    ("ими", "ий"),
    ("ым", "ый"),
    ("им", "ий"),
    ("ых", "ый"),
    ("их", "ий"),
    ("ые", "ый"),
    ("ие", "ий"),
    ("ая", "ый"),
    ("яя", "ий"),
    ("ое", "ый"),
    ("ее", "ий"),
    ("ую", "ый"),
    ("юю", "ий"),
    ("ой", "ый"),
    ("ей", "ий"),
    ("і", "ий"),
    ("ого", "ий"),
    ("ої", "ий"),
    ("а", "ий"),
    ("ами", "а"),
    ("ями", "я"),
    ("ы", "а"),
    ("и", "а"),
    ("и", "я"),
    ("и", "ь"),
    ("ы", ""),
    ("ов", ""),
    ("ам", ""),
    ("ах", ""),
    ("ом", ""),
    ("а", ""),
    ("у", ""),
    ("е", ""),
    ("ии", "ия"),
    ("ия", "ие"),
    ("ой", "а"),
    ("ей", "я"),
];

struct Index {
    path: PathBuf,
    entries: Vec<(String, u64)>,
}

impl Index {
    fn build(path: PathBuf) -> Result<Index, String> {
        let file = fs::File::open(&path).map_err(|e| e.to_string())?;
        let mut reader = BufReader::new(file);
        let mut entries = Vec::new();
        let mut line = String::new();
        let mut offset: u64 = 0;
        let mut first = true;

        loop {
            line.clear();
            let read = reader.read_line(&mut line).map_err(|e| e.to_string())?;
            if read == 0 {
                break;
            }
            let start = offset;
            offset += read as u64;
            if first {
                first = false;
                continue;
            }
            let text = line.trim_end_matches(['\r', '\n']);
            if let Some((word, count)) = text.rsplit_once('|') {
                if let Ok(count) = count.trim().parse::<usize>() {
                    if !word.is_empty() && !word.starts_with('(') && word != "-" {
                        entries.push((word.to_lowercase(), start));
                    }
                    for _ in 0..count {
                        line.clear();
                        let n = reader.read_line(&mut line).map_err(|e| e.to_string())?;
                        if n == 0 {
                            break;
                        }
                        offset += n as u64;
                    }
                }
            }
        }

        entries.sort_by(|a, b| a.0.cmp(&b.0));
        entries.dedup_by(|a, b| a.0 == b.0);
        Ok(Index { path, entries })
    }

    fn find_exact(&self, word: &str) -> Option<u64> {
        self.entries
            .binary_search_by(|(w, _)| w.as_str().cmp(word))
            .ok()
            .map(|i| self.entries[i].1)
    }

    fn find_lemma(&self, word: &str) -> Option<(String, u64)> {
        let chars: Vec<char> = word.chars().collect();
        let len = chars.len();
        if len < 4 {
            return None;
        }
        for &(from, to) in SUFFIX_RULES {
            if let Some(stem) = word.strip_suffix(from) {
                if stem.chars().count() >= 3 {
                    let candidate = format!("{stem}{to}");
                    if let Some(o) = self.find_exact(&candidate) {
                        return Some((candidate, o));
                    }
                }
            }
        }

        let min_prefix = 3.max(len - len / 3).max(len.saturating_sub(4));
        for plen in (min_prefix..len).rev() {
            let prefix: String = chars[..plen].iter().collect();
            let from = self
                .entries
                .partition_point(|(w, _)| w.as_str() < prefix.as_str());
            let mut best: Option<(usize, usize, &(String, u64))> = None;
            for e in self.entries[from..].iter().take(300) {
                if !e.0.starts_with(&prefix) {
                    break;
                }
                if e.0.contains(' ') {
                    continue;
                }
                let hw_len = e.0.chars().count();
                let rest = hw_len - plen;
                if rest > 3 || rest > (len - plen) + 1 {
                    continue;
                }
                let diff = hw_len.abs_diff(len);
                if best.map_or(true, |(r, d, _)| (rest, diff) < (r, d)) {
                    best = Some((rest, diff, e));
                }
            }
            if let Some((_, _, e)) = best {
                return Some(e.clone());
            }
        }
        None
    }

    fn read_entry(&self, offset: u64) -> Result<Vec<SynonymGroup>, String> {
        let mut file = fs::File::open(&self.path).map_err(|e| e.to_string())?;
        file.seek(SeekFrom::Start(offset))
            .map_err(|e| e.to_string())?;
        let mut reader = BufReader::new(file);
        let mut header = String::new();
        reader.read_line(&mut header).map_err(|e| e.to_string())?;
        let headword = header
            .trim_end()
            .rsplit_once('|')
            .map(|(w, _)| w.to_lowercase())
            .unwrap_or_default();
        let count = header
            .trim_end()
            .rsplit_once('|')
            .and_then(|(_, c)| c.trim().parse::<usize>().ok())
            .unwrap_or(0);

        let mut groups: Vec<SynonymGroup> = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for _ in 0..count {
            let mut line = String::new();
            if reader.read_line(&mut line).map_err(|e| e.to_string())? == 0 {
                break;
            }
            let mut parts = line.trim_end().split('|');
            let pos = parts.next().unwrap_or("").trim();
            let pos = pos.trim_start_matches('(').trim_end_matches(')').trim();
            let pos = match pos {
                "-" | "синоним" | "" => String::new(),
                other => other.to_string(),
            };
            let lower_pos = pos.to_lowercase();
            if lower_pos.contains("antonym")
                || lower_pos.contains("антоним")
                || lower_pos.contains("antonim")
            {
                continue;
            }

            let mut terms = Vec::new();
            for raw in parts {
                if raw.contains("(antonym)") || raw.contains("(антоним)") {
                    continue;
                }
                let mut term = raw.trim();
                while term.starts_with('(') {
                    match term.find(')') {
                        Some(i) => term = term[i + 1..].trim_start(),
                        None => break,
                    }
                }
                let term = match term.find(" (") {
                    Some(i) => &term[..i],
                    None => term,
                }
                .trim();
                if term.is_empty() || term.to_lowercase() == headword {
                    continue;
                }
                if seen.insert(term.to_lowercase()) {
                    terms.push(term.to_string());
                }
            }
            if terms.is_empty() {
                continue;
            }
            if let Some(g) = groups.iter_mut().find(|g| g.pos == pos) {
                g.terms.extend(terms);
            } else {
                groups.push(SynonymGroup { pos, terms });
            }
        }
        Ok(groups)
    }
}

fn indexes() -> &'static Mutex<HashMap<String, Arc<Index>>> {
    static INDEXES: OnceLock<Mutex<HashMap<String, Arc<Index>>>> = OnceLock::new();
    INDEXES.get_or_init(|| Mutex::new(HashMap::new()))
}

fn get_index(app: &AppHandle, lang: &str) -> Result<Option<Arc<Index>>, String> {
    if let Some(idx) = indexes().lock().ok().and_then(|m| m.get(lang).cloned()) {
        return Ok(Some(idx));
    }
    let path = thesaurus_path(app, lang)?;
    if !path.exists() {
        return Ok(None);
    }
    let idx = Arc::new(Index::build(path)?);
    if let Ok(mut m) = indexes().lock() {
        m.insert(lang.to_string(), idx.clone());
    }
    Ok(Some(idx))
}

#[derive(Serialize)]
pub struct SynonymGroup {
    pub pos: String,
    pub terms: Vec<String>,
}

#[derive(Serialize)]
pub struct ThesaurusResult {
    pub status: String,
    pub lemma: Option<String>,
    pub groups: Vec<SynonymGroup>,
    pub size_mb: Option<u32>,
}

impl ThesaurusResult {
    fn status(status: &str, size_mb: Option<u32>) -> Self {
        ThesaurusResult {
            status: status.into(),
            lemma: None,
            groups: Vec::new(),
            size_mb,
        }
    }
}

#[tauri::command]
pub async fn thesaurus_lookup(
    app: AppHandle,
    word: String,
    lang: String,
) -> Result<ThesaurusResult, String> {
    let lang = base_lang(&lang);
    let Some((_, size)) = source_for(&lang) else {
        return Ok(ThesaurusResult::status("unsupported", None));
    };

    tauri::async_runtime::spawn_blocking(move || {
        let Some(idx) = get_index(&app, &lang)? else {
            return Ok(ThesaurusResult::status("not_installed", Some(size)));
        };

        let key = word.trim().to_lowercase().replace('ё', "е");
        let key_orig = word.trim().to_lowercase();
        let found = idx
            .find_exact(&key_orig)
            .map(|o| (None, o))
            .or_else(|| idx.find_exact(&key).map(|o| (None, o)))
            .or_else(|| idx.find_lemma(&key_orig).map(|(w, o)| (Some(w), o)));

        match found {
            Some((lemma, offset)) => {
                let groups = idx.read_entry(offset)?;
                if groups.is_empty() {
                    return Ok(ThesaurusResult::status("not_found", None));
                }
                Ok(ThesaurusResult {
                    status: "ok".into(),
                    lemma,
                    groups,
                    size_mb: None,
                })
            }
            None => Ok(ThesaurusResult::status("not_found", None)),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn thesaurus_download(app: AppHandle, lang: String) -> Result<(), String> {
    let lang = base_lang(&lang);
    let (remote, _) = source_for(&lang).ok_or("No open thesaurus for this language")?;
    let path = thesaurus_path(&app, &lang)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(15 * 60))
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client
        .get(format!("{REPO_RAW}/{remote}"))
        .send()
        .await
        .map_err(|e| format!("Thesaurus download failed: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("Thesaurus download failed ({})", response.status()));
    }

    let mut bytes: Vec<u8> = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Thesaurus download failed: {e}"))?
    {
        bytes.extend_from_slice(&chunk);
    }

    let text = decode(&bytes);
    let body = match text.split_once('\n') {
        Some((_, rest)) => rest,
        None => return Err("Downloaded thesaurus is empty".into()),
    };

    let tmp = path.with_extension("dat.tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(b"UTF-8\n").map_err(|e| e.to_string())?;
        f.write_all(body.as_bytes()).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;

    if let Ok(mut m) = indexes().lock() {
        m.remove(&lang);
    }
    Ok(())
}

fn decode(bytes: &[u8]) -> String {
    let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    let first_line = bytes.split(|b| *b == b'\n').next().unwrap_or(&[]);
    let encoding = String::from_utf8_lossy(first_line).trim().to_uppercase();
    if encoding.starts_with("ISO") || encoding.contains("8859") || encoding.contains("LATIN") {
        bytes.iter().map(|&b| b as char).collect()
    } else {
        String::from_utf8_lossy(bytes).into_owned()
    }
}
