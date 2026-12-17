// No startup tab, telemetry, update check or document persistence.
// Every click opens an independent editor; documents live in that tab only.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({url:chrome.runtime.getURL('editor.html')});
});
