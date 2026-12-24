/* Proofreader AI providers. Everyone brings their own key, or uses a free choice.
   Keys are sent only to the provider that the person chose.
   MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  /* kind: how the API works. local: the text stays on the computer. cloud: the text goes to the provider. */
  AP.PROVIDERS = [
    { id: "rules", label: "Free rules only (no AI)", kind: "none", needsKey: false, local: true,
      help: "Instant checks for common mistakes. No AI, no cost, nothing leaves your computer. Rewrite and Reply need an AI." },
    { id: "chrome", label: "Chrome on-device AI (free, private)", kind: "chrome", needsKey: false, local: true, chromeOnly: true,
      help: "Google's small AI built into Chrome. Free, private, works offline. Needs a fairly powerful computer. Only in the Chrome extension." },
    { id: "ollama", label: "Ollama on this computer (free, private)", kind: "openai", needsKey: false, local: true,
      base: "http://localhost:11434/v1", models: ["llama3.2", "qwen3", "gemma3"],
      help: "Free AI that runs on your own computer. Install Ollama from ollama.com, download a model, and allow the add-on to reach it (see the README)." },
    { id: "openrouter", label: "OpenRouter (has a free tier)", kind: "openai", needsKey: true, cloud: true,
      base: "https://openrouter.ai/api/v1", models: ["openrouter/free"], keyUrl: "https://openrouter.ai/settings/keys", keyHint: "sk-or-...",
      help: "One key for hundreds of models. The model openrouter/free is free, with daily limits." },
    { id: "gemini", label: "Google Gemini", kind: "gemini", needsKey: true, cloud: true,
      models: ["gemini-3.8-flash", "gemini-3.5-flash-lite"], keyUrl: "https://aistudio.google.com/apikey", keyHint: "AIza...",
      help: "Cheap and fast. Turn on billing so that Google does not use your text to improve its products." },
    { id: "openai", label: "OpenAI (GPT)", kind: "openai", needsKey: true, cloud: true,
      base: "https://api.openai.com/v1", models: ["gpt-5-mini", "gpt-5-nano"], keyUrl: "https://platform.openai.com/api-keys", keyHint: "sk-...",
      help: "Pay as you go. The mini and nano models are cheap." },
    { id: "anthropic", label: "Anthropic Claude", kind: "anthropic", needsKey: true, cloud: true,
      models: ["claude-sonnet-5-5", "claude-haiku-5-5"], keyUrl: "https://platform.claude.com/settings/keys", keyHint: "sk-ant-...",
      help: "Follows your style rules most closely. Haiku is the cheaper model." },
    { id: "mistral", label: "Mistral", kind: "openai", needsKey: true, cloud: true,
      base: "https://api.mistral.ai/v1", models: ["mistral-small-latest", "ministral-8b-latest"], keyUrl: "https://console.mistral.ai/api-keys", keyHint: "",
      help: "European provider. Small models are very cheap." },
    { id: "deepseek", label: "DeepSeek", kind: "openai", needsKey: true, cloud: true,
      base: "https://api.deepseek.com", models: ["deepseek-chat"], keyUrl: "https://platform.deepseek.com/api_keys", keyHint: "sk-...",
      help: "Very cheap. Check that its data terms suit you." },
    { id: "groq", label: "Groq", kind: "openai", needsKey: true, cloud: true,
      base: "https://api.groq.com/openai/v1", models: ["openai/gpt-oss-20b", "llama-3.1-8b-instant"], keyUrl: "https://console.groq.com/keys", keyHint: "gsk_...",
      help: "Very fast open models. Has a free tier with limits." },
    { id: "custom", label: "Other (works like OpenAI)", kind: "openai", needsKey: false, cloud: true,
      base: "", models: [],
      help: "Any service with an OpenAI-style chat API: for example Azure OpenAI, Together, LM Studio. Enter its address and model." }
  ];

  AP.provider = function (id) {
    for (var i = 0; i < AP.PROVIDERS.length; i++) if (AP.PROVIDERS[i].id === id) return AP.PROVIDERS[i];
    return AP.PROVIDERS[0];
  };

  /* The active choice from the settings. */
  AP.activeConfig = function (s) {
    var p = AP.provider(s.provider || "rules");
    var keys = s.keys || {};
    var models = s.models || {};
    var bases = s.baseUrls || {};
    return {
      provider: p.id,
      kind: p.kind,
      apiKey: keys[p.id] || "",
      model: (models[p.id] || "").trim() || (p.models && p.models[0]) || "",
      baseUrl: ((bases[p.id] || "").trim() || p.base || "").replace(/\/+$/, "")
    };
  };

  AP.isLocal = function (id) { return !!AP.provider(id).local; };

  function friendlyError(provider, status, message) { return AP.providerError(AP.provider(provider).label, status, message); }

  AP.providerError = function (name, status, message) {
    var m = message || "";
    if (status === 401 || /api key not valid|invalid api key|API_KEY_INVALID|incorrect api key|unauthori[sz]ed/i.test(m)) {
      return "Your API key is not correct for " + name + ". Open the settings and paste it again.";
    }
    if (status === 402) return name + " says that your credit is used up. Add credit, or choose a free option.";
    if (status === 403) return "Your API key does not have permission for this. Check it with " + name + ".";
    if (status === 404) return "The model or address was not found. Check the model name in the settings.";
    if (status === 429) return "Too many checks at once, or your limit is used up. Wait a minute and try again.";
    if (status === 529 || status >= 500) return name + " is busy. Try again in a minute.";
    return "Error " + status + (m ? ": " + m : "");
  };

  async function readError(res) {
    try {
      var j = await res.json();
      return (j && j.error && (j.error.message || j.error)) || j.message || "";
    } catch (e) { return ""; }
  }

  async function post(url, headers, body, provider) {
    var res;
    try {
      res = await fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body) });
    } catch (e) {
      if (provider === "ollama") throw new Error("Cannot reach Ollama on this computer. Check that Ollama is running and allows this add-on (see the README).");
      throw new Error("Cannot reach " + AP.provider(provider).label + ". Check your internet connection.");
    }
    if (!res.ok) throw new Error(friendlyError(provider, res.status, String(await readError(res))));
    return res.json();
  }

  /* Reads JSON from a model answer, also when it is inside ``` fences or has words around it. */
  AP.parseJSON = function (raw) {
    if (raw && typeof raw === "object") return raw;
    var s = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
    try { return JSON.parse(s); } catch (e) {}
    var a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try { return JSON.parse(s.slice(a, b + 1)); } catch (e) {}
    }
    throw new Error("The AI gave an answer that could not be read. Try again, or choose another model.");
  };

  function toGeminiSchema(s) {
    if (!s || typeof s !== "object") return s;
    var out = {};
    Object.keys(s).forEach(function (k) {
      if (k === "type") out.type = String(s.type).toUpperCase();
      else if (k === "properties") {
        out.properties = {};
        Object.keys(s.properties).forEach(function (p) { out.properties[p] = toGeminiSchema(s.properties[p]); });
        out.propertyOrdering = Object.keys(s.properties);
      } else if (k === "items") out.items = toGeminiSchema(s.items);
      else if (k === "required" || k === "enum" || k === "description") out[k] = s[k];
    });
    return out;
  }

  var JSON_FORMAT_OK = { openai: true, mistral: true, deepseek: true, groq: true };

  /* Sends one request and returns the parsed JSON answer.
     cfg: from activeConfig. task: { system, user, schema, temperature }. */
  AP.callJSON = async function (cfg, task) {
    var p = AP.provider(cfg.provider);
    if (p.kind === "none") throw new Error("Choose an AI in the settings for this. Free choices: Chrome on-device AI, Ollama, or OpenRouter's free tier.");
    if (p.needsKey && !cfg.apiKey) throw new Error("No API key yet for " + p.label + ". Open the settings and paste your key.");
    var temperature = typeof task.temperature === "number" ? task.temperature : 0;

    if (p.kind === "chrome") {
      if (typeof AP.chromeAI !== "function") throw new Error("Chrome on-device AI works only in the Chrome extension. Choose another AI here.");
      return AP.parseJSON(await AP.chromeAI({ system: task.system, user: task.user, schema: task.schema, temperature: temperature }));
    }

    if (p.kind === "anthropic") {
      var tool = { name: "answer", description: "Give the answer.", input_schema: task.schema };
      var a = await post("https://api.anthropic.com/v1/messages", {
        "content-type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      }, {
        model: cfg.model,
        max_tokens: 4000,
        system: [{ type: "text", text: task.system, cache_control: { type: "ephemeral" } }],
        tools: [tool],
        tool_choice: { type: "tool", name: "answer" },
        messages: [{ role: "user", content: task.user }]
      }, p.id);
      var tu = (a.content || []).filter(function (c) { return c.type === "tool_use"; })[0];
      if (!tu || !tu.input) throw new Error("Claude gave no result. Try again.");
      return tu.input;
    }

    if (p.kind === "gemini") {
      var g = await post("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(cfg.model) + ":generateContent", {
        "content-type": "application/json",
        "x-goog-api-key": cfg.apiKey
      }, {
        systemInstruction: { parts: [{ text: task.system }] },
        contents: [{ role: "user", parts: [{ text: task.user }] }],
        generationConfig: {
          temperature: temperature,
          maxOutputTokens: 8000,
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(task.schema)
        }
      }, p.id);
      var cand = g && g.candidates && g.candidates[0];
      if (!cand) {
        var reason = g && g.promptFeedback && g.promptFeedback.blockReason;
        throw new Error(reason ? "Gemini refused the text (" + reason + ")." : "Gemini gave no result. Try again.");
      }
      var gt = ((cand.content && cand.content.parts) || []).filter(function (x) { return x.text && !x.thought; })
        .map(function (x) { return x.text; }).join("");
      return AP.parseJSON(gt);
    }

    /* OpenAI and every service that works like it. */
    if (!cfg.baseUrl) throw new Error("Enter the address of the AI service in the settings.");
    if (!cfg.model) throw new Error("Enter a model name in the settings.");
    var headers = { "content-type": "application/json" };
    if (cfg.apiKey) headers.authorization = "Bearer " + cfg.apiKey;
    if (p.id === "openrouter") { headers["X-Title"] = "Proofreader"; }
    var body = {
      model: cfg.model,
      messages: [
        { role: "system", content: task.system + "\n\nAnswer with one JSON object only, no other words." },
        { role: "user", content: task.user }
      ]
    };
    if (p.id === "openai") {
      body.max_completion_tokens = 6000;
    } else {
      body.max_tokens = 4000;
      body.temperature = temperature;
    }
    if (JSON_FORMAT_OK[p.id]) body.response_format = { type: "json_object" };
    var o = await post(cfg.baseUrl + "/chat/completions", headers, body, p.id);
    var msg = o && o.choices && o.choices[0] && o.choices[0].message;
    if (!msg || !msg.content) throw new Error(p.label + " gave no result. Try again.");
    var content = typeof msg.content === "string" ? msg.content
      : (msg.content || []).map(function (c) { return c.text || ""; }).join("");
    return AP.parseJSON(content);
  };

  /* A very small request to check that the key, address and model work. */
  AP.testConfig = async function (cfg) {
    var p = AP.provider(cfg.provider);
    if (p.kind === "none") return true;
    var r = await AP.callJSON(cfg, {
      system: "You check that a connection works.",
      user: "Answer with this JSON: {\"ok\": true}",
      schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] }
    });
    if (!r || r.ok === undefined) throw new Error("The AI answered, but not as expected. Try another model.");
    return true;
  };
})(typeof self !== "undefined" ? self : this);
