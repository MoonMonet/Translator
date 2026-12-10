**Additions**

- **Matching highlight.** Select text in the source and the matching sentence and exact phrase light up in the translation, and the other way round. One click selects a whole word in either field.
- **Edit the translation, the source follows.** Pick an alternative, type your own word or edit the whole translation. The change is carried back into the source text, with Undo.
- **Offline synonyms.** Click a word to see synonyms from the open LibreOffice thesauri (~19 languages). Each dictionary is downloaded once and then works offline. Words are matched by their base form.
- **Keyboard layout fix.** `ghbdtn vbh` → `привет мир`, triggered by two wrong-layout words in a row, with Undo. It can also switch the system layout (Linux, Windows). Both are toggles in Settings.
- **Swap from Auto-detect.** The swap button uses the detected language instead of being disabled.
- **Google → Bing fallback.** When Google rate-limits requests, Bing translates instead and the status bar says so.
- **Resizable windows.** Drag any edge to resize, with larger corner areas (Windows + Linux)
- **Everything in the popup.** All of the above also works in the Ctrl+C+C popup, and it picks the translation direction based on the detected language.

**Improvements & Fixes**

**Translation:**
- A slow, outdated result no longer overwrites a newer one.
- Better language detection (franc-min plus script rules). Lara now detects the source language itself.
- Network timeouts and a shared HTTP client: fewer Google blocks, and readable errors instead of an HTML page.
- Long texts work with Google. DeepL language codes are fixed.
- Bing works again through Microsoft's new endpoint.
- Settings are written atomically, so the file can no longer get corrupted.

**Popup:**
- No double translation on open, and no translating into the same language.
- The word alternatives window is no longer clipped. Replacing a word keeps its punctuation and capitalization.
- **Replace** pastes back into the window the popup was opened from (Windows, Linux: X11, XWayland) and shows the reason if it fails.
- Settings changed in the main window are picked up right away.
- Layout detection is stricter: profanity, slang and rare words are no longer "fixed" by mistake.

Big Thanks to [@dikson411](https://github.com/dikson411) that he helps this translator app with his own fixes! :)

**Future plans:**

- Add AI API keys that also could be used instead of translators API keys.
