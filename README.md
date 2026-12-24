# Proofreader

Proofread, rewrite, translate, dictate and draft email replies **in your own style**, in Chrome and in Outlook.

- **Check** finds your mistakes. A free check with no AI runs as you type. An AI check can run too.
- **Rewrite** rewords what you typed: Clearer, Firmer, Softer, Formal or Shorter.
- **Reply** drafts a reply to the email that you are answering.
- **Translate** works between English and Hebrew: what you wrote, or an email that you received. One email can show both languages, each in its own direction.
- **Dictate** types what you say, as clean text in your style. English, Hebrew or both. It is off until you choose a speech service.
- **Quick replies** adds your saved replies with one click. No AI.
- **Check on Send** (Outlook): finds mistakes when you click Send, with a Fix button.

You choose how much AI to use, from none at all to your own AI key.

## Choose your AI

| Choice | Cost | Where your text goes |
| --- | --- | --- |
| Free rules only (no AI) | Free | Nowhere. Stays on your computer. |
| Chrome on-device AI (Gemini Nano) | Free | Nowhere. Runs inside Chrome. Chrome extension only. Needs a fairly powerful computer. |
| Ollama | Free | Nowhere. Runs on your computer. |
| OpenRouter | Free tier with daily limits, or pay as you go | OpenRouter and the model provider |
| Google Gemini | Pay as you go, cheap | Google |
| OpenAI (GPT) | Pay as you go, cheap with mini or nano models | OpenAI |
| Anthropic Claude | Pay as you go | Anthropic |
| Mistral, DeepSeek, Groq | Pay as you go, cheap; some have free tiers | That provider |
| Other (works like OpenAI) | Depends | The service that you enter |

Model names change often. Each choice suggests models, and you can type any model name that your provider offers.

**Your key stays on your computer** (Chrome) or in your own mailbox settings (Outlook). It is sent only to the provider that you chose. Nobody else runs a server in between.

## Dictation

Choose a speech service in the settings:

| Choice | Where the sound goes |
| --- | --- |
| Chrome on this computer | Nowhere. Only for languages that Chrome can download. Chrome extension only. |
| My own speech server | To the address that you enter. Use one on your own computer to keep the sound there. |
| Google Gemini, OpenAI, Groq | To that company, with your own key. |

Proofreader never saves a recording. It shows a warning before the first recording goes to a cloud service. It cannot hide names or amounts in sound.

In Chrome, dictation opens a small window, because websites do not let an extension use the microphone. Some Outlook versions block the microphone. The add-in then offers a separate window. If that is blocked too, dictate in Chrome and copy the text. Run the microphone test in the Outlook settings to check yours.

## Translation

The AI translates with private details hidden. Chrome can also translate on your computer, free, in the Chrome extension. Hidden names stay in their original letters. Ask a person who knows the language to check important emails.

## Privacy

- The free check never sends your text anywhere.
- When a **cloud** AI rewrites or drafts, Proofreader first replaces private details with labels such as `[NAME1]`, `[AMOUNT1]`, `[DATE1]`, `[EMAIL1]`, `[PHONE1]`, `[ADDRESS1]`, `[POSTCODE1]`. The AI writes with the labels. Proofreader puts the real details back on your computer. You can turn this off, and you can add your own words to hide (client names, company names).
- The AI **check** needs the exact text, so it sends the text as it is. If you need full privacy, use the free rules, Chrome on-device AI or Ollama.
- Proofreader skips your saved signature and the earlier emails in a thread when it checks.

See [PRIVACY.md](PRIVACY.md).

## My style

In the settings, under **My style**, you can describe how you write ("short emails, no greetings, UK English"), list words that must never change, list your usual typos (`Teh -> The`), and say where your signature starts. These stay private on your computer or in your mailbox. The Chrome extension can **export** them to a file, and both add-ons can **import** that file.

## Install the Chrome extension

1. Build it (see below), or download `proofreader-chrome.zip` from the [Releases](../../releases) page when a release is there.
2. Extract it to a folder that you keep.
3. Go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the folder.
4. The settings open. Choose your AI and click **Save and test**.

Proofreader runs by itself only on Gmail, Outlook on the web and LinkedIn. On any other site, right-click in a text box and choose **Proofreader**, or click its icon. Chrome then gives it access to that one tab.

Use: click in an email or post box. A **Proofread** button shows in the corner. A small number on it means the free check found mistakes. Click it, or press **Alt+Shift+P**.

To draft a reply in Gmail or Outlook on the web: open the email, click in your reply box, open Proofreader and click **Reply**. On other sites, select the text of the email first.

## Install the Outlook add-in

The add-in is a small website. You host it yourself (any HTTPS static host, for example Netlify, GitHub Pages or Cloudflare Pages), then add it to Outlook.

1. Make a new ID for your add-in, for example with `uuidgen` or an online GUID generator.
2. Build it:
   ```
   npm install
   BASE_URL=https://your-site.example ADDIN_ID=<your GUID> npm run build
   ```
3. Upload the folder `dist/outlook-addin/` to your site.
4. In Outlook, go to **File > Manage Add-ins** (or **Get Add-ins**), then **My add-ins > Custom add-ins > Add a custom add-in > Add from URL**, and enter `https://your-site.example/manifest.xml`.
5. Start a new email and click **Proofread** on the Message tab (or under **Apps**). Open **Settings** in the pane.

Notes:
- Check on Send needs a recent Outlook (Mailbox requirement set 1.12 or newer). Classic Outlook for Windows, new Outlook and Outlook on the web support it.
- Your organisation may block custom add-ins. An admin can allow them (Exchange admin centre > Roles > User roles > Default Role Assignment Policy > "My Custom Apps").
- Outlook can block services on your own computer (Ollama or a speech server), because the add-in is a website. They work best in the Chrome extension.
- In Outlook, the AI is called from the add-in page. A few providers do not allow calls from a web page. If a provider says "Cannot reach", try another provider.

## Ollama (free, on your computer)

1. Install Ollama from ollama.com and download a model, for example `ollama pull llama3.2`.
2. Allow Proofreader to reach it. Set the environment variable `OLLAMA_ORIGINS` before Ollama starts, for example `chrome-extension://*,https://your-site.example`, then restart Ollama.
3. In Proofreader, choose **Ollama** and the model name.

## Build and test

```
npm install
npm test        # logic tests, a build, and UI tests with a fake Chrome and a fake Outlook
npm run build   # makes dist/
python3 tests/browser_test.py   # tests the built extension in a real Chromium (needs: pip install playwright && playwright install chromium)
```

Project layout:

- `shared/` the code that both add-ons use: free rules, privacy filter, prompts, AI providers, tasks.
- `chrome-extension/` the Chrome extension.
- `outlook-addin/` the Outlook add-in. `manifest.template.xml` becomes `manifest.xml` in the build.
- `tests/` tests.

## Licence

MIT. See [LICENSE](LICENSE).
