# Privacy

Proofreader has no server and no account. The project collects no data.

## What stays on your computer

- Your settings, your style notes and your quick replies. In Outlook they are saved in your own mailbox settings.
- Your API key. It is sent only to the AI provider that you chose.
- Everything that the free rules check.
- Everything that Chrome on-device AI or Ollama reads.

## What goes to a cloud AI

Only when you choose a cloud AI (OpenRouter, Gemini, OpenAI, Claude, Mistral, DeepSeek, Groq or another service):

- **Check:** the text that you typed, without your saved signature and without the earlier emails in the thread. If you turn on "Check my email when I click Send", this also happens when you click Send.
- **Rewrite:** the text that you typed, with private details hidden (see below).
- **Translate:** the text that you choose, with private details hidden. Chrome's private translation sends nothing.
- **Dictate:** your voice recording goes to the speech service that you chose. Private details **cannot** be hidden in sound. The written words then go to your writing AI, with private details hidden.
- **Reply:** the email that you answer, your notes and what you typed, with private details hidden.

## Recordings

- Dictation is off until you choose a speech service.
- Proofreader shows a warning, and you must agree, before the first recording for each cloud service.
- A recording stays in memory. Proofreader never saves it, and drops it as soon as it is sent or the window closes.
- The speech service has its own rules about keeping recordings. Read them.

## How hiding works

Before the text leaves your computer, Proofreader replaces:

- email addresses, web links, phone numbers, UK postcodes, street addresses, money amounts, percentages, dates, long reference numbers and bank numbers (IBAN)
- the same kinds of details in Hebrew
- names after a greeting or sign-off ("Hi Sarah", "Thanks, Tom"), the names of the people that you write to (Outlook), and the words in your "Also hide these" list

with labels such as `[NAME1]` or `[AMOUNT2]`. The AI only sees the labels. Proofreader puts the real details back when the answer arrives.

Hiding is a safety net, not a promise. Pattern matching can miss a detail, for example a name in the middle of a sentence. Add such names to your "Also hide these" list. For full privacy, use the free rules, Chrome on-device AI or Ollama.

## Providers' terms

Each AI provider has its own terms for API data. Some free tiers can use your text to improve their products. Read your provider's terms, and turn on paid billing where that changes how your data is used.
