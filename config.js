// Englishspear settings. This file holds NO secrets: it only says where the
// app's private scoring server lives. Paste your Cloudflare Worker address
// between the quotes below (for example 'https://speakup-score.yourname.workers.dev').
// Leave it empty and the app still works, but shows "scoring isn't switched on yet".
window.SPEAKUP_CONFIG = {
  serverUrl: 'https://speakup-score.anand8486.workers.dev',
  // The saved Tutor voice: a folder in voice/. Use '' to switch the saved clips off,
  // and every line then comes from the server's voice instead.
  // OmniVoice may NOT be used once the app earns money (see voice/omnivoice/LICENCE.md).
  savedVoice: 'omnivoice',
  // The Kokoro voice server, for lines with no saved clip (SETUP.md, Part 2e).
  // While this is false, those lines use Microsoft's voice.
  kokoroVoice: false
};
