/* Proofreader free rules: instant checks with no AI. Nothing leaves the computer.
   Each rule returns edits in the same shape as the AI: { find, replace, was, now, type, start, source: "rules" }.
   MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  /* Common UK English typos. People add their own in the settings ("wrong -> right", one per line). */
  var TYPOS = {
    recieve: "receive", recieved: "received", seperate: "separate", seperately: "separately",
    definately: "definitely", accomodation: "accommodation", occured: "occurred", untill: "until",
    alot: "a lot", wich: "which", becuase: "because", beleive: "believe", goverment: "government",
    freind: "friend", adress: "address", buisness: "business", tommorow: "tomorrow", tommorrow: "tomorrow",
    tomorow: "tomorrow", wierd: "weird", recomend: "recommend", reccomend: "recommend", oppurtunity: "opportunity",
    intrest: "interest", guarentee: "guarantee", calender: "calendar", enviroment: "environment",
    existance: "existence", independant: "independent", neccessary: "necessary", necesary: "necessary",
    occassion: "occasion", posession: "possession", publically: "publicly", refered: "referred",
    succesful: "successful", successfull: "successful", truely: "truly", tounge: "tongue", thier: "their",
    atatched: "attached", attatched: "attached", tennant: "tenant", tennants: "tenants", morgage: "mortgage",
    mortage: "mortgage", solicitior: "solicitor", solictor: "solicitor", valution: "valuation",
    reagrds: "regards", regardsd: "regards", regartds: "regards", rgards: "regards", thnaks: "thanks",
    thankyou: "thank you", wednsday: "Wednesday", wensday: "Wednesday", febuary: "February",
    acheive: "achieve", agressive: "aggressive", apparantly: "apparently", arguement: "argument",
    begining: "beginning", commited: "committed", concious: "conscious", embarass: "embarrass",
    foward: "forward", fourty: "forty", grammer: "grammar", harrass: "harass", immediatly: "immediately",
    knowlege: "knowledge", liason: "liaison", noticable: "noticeable", persue: "pursue", priviledge: "privilege",
    reccommend: "recommend", relevent: "relevant", resturant: "restaurant", sucess: "success", wether: "whether"
  };

  /* UK spelling for common US spellings. */
  var UK = {
    organize: "organise", organized: "organised", organizing: "organising", realize: "realise",
    realized: "realised", apologize: "apologise", apologized: "apologised", recognize: "recognise",
    recognized: "recognised", color: "colour", favor: "favour", favorite: "favourite", behavior: "behaviour",
    canceled: "cancelled", canceling: "cancelling", analyze: "analyse", analyzed: "analysed", prioritize: "prioritise",
    finalize: "finalise", finalized: "finalised", authorize: "authorise", authorized: "authorised",
    labor: "labour", neighbor: "neighbour", honor: "honour", skeptical: "sceptical", catalog: "catalogue"
  };

  /* Missing apostrophes. Words that are also real words (ill, well, were, wont, its, lets, shell) are left out. */
  var APOS = {
    cant: "can't", dont: "don't", didnt: "didn't", doesnt: "doesn't", isnt: "isn't", wasnt: "wasn't",
    werent: "weren't", havent: "haven't", havnt: "haven't", hasnt: "hasn't", hadnt: "hadn't", couldnt: "couldn't",
    wouldnt: "wouldn't", shouldnt: "shouldn't", arent: "aren't", thats: "that's", theres: "there's",
    whats: "what's", im: "I'm", ive: "I've", youll: "you'll", youve: "you've", theyll: "they'll", theyve: "they've",
    oclock: "o'clock", wouldve: "would've", couldve: "could've", shouldve: "should've"
  };

  var userTypos = {};
  var keepWords = {};

  /* Settings: typo lines like "wrong -> right", and words that must never change. */
  AP.setRuleOptions = function (opts) {
    userTypos = {};
    keepWords = {};
    String((opts && opts.typos) || "").split(/\n/).forEach(function (line) {
      var m = /^\s*(.+?)\s*(?:->|=>|→|=)\s*(.+?)\s*$/.exec(line);
      if (m) userTypos[m[1].toLowerCase()] = m[2];
    });
    String((opts && opts.keep) || "").split(/[\n,]/).forEach(function (w) {
      w = w.trim().toLowerCase();
      if (w) keepWords[w] = true;
    });
  };

  function keepCase(original, fixed) {
    if (/^[A-Z]/.test(original) && /^[a-z]/.test(fixed)) return fixed[0].toUpperCase() + fixed.slice(1);
    return fixed;
  }

  /* Places the rules must not touch: web links, email addresses and @handles. */
  function protectedSpans(text) {
    var spans = [];
    var re = /(https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+|@\w+|\b[\w-]+\.(?:com|co\.uk|org|net|uk|io|ai|dev)\b\S*)/gi;
    var m;
    while ((m = re.exec(text))) spans.push([m.index, m.index + m[0].length]);
    return spans;
  }

  AP.localCheck = function (text) {
    var edits = [];
    var spans = protectedSpans(text);
    function blocked(a, b) { return spans.some(function (s) { return a < s[1] && b > s[0]; }); }
    function add(start, find, replace, type, guess) {
      if (find === replace || blocked(start, start + find.length)) return;
      edits.push({ start: start, find: find, replace: replace, was: find.trim(), now: replace.trim(), type: type, guess: !!guess, source: "rules" });
    }
    var m, re;

    /* 1. Space before ? ! or a full stop at the end of a phrase. */
    re = /([A-Za-z0-9)'"\u2019])( +)([?!]+|\.(?!\.))(?=\s|$|["'\u2019)])/g;
    while ((m = re.exec(text))) {
      add(m.index + m[1].length, m[2] + m[3], m[3], "space");
    }

    re = /([A-Za-z0-9)])( +)(,)(?=\s|$)/g;
    while ((m = re.exec(text))) add(m.index + m[1].length, m[2] + ",", ",", "space");

    /* 2. Two full stops (a real ... is kept). */
    re = /([^.])\.\.(?!\.)/g;
    while ((m = re.exec(text))) add(m.index + 1, "..", ".", "punctuation");

    /* 3. Small "i" on its own, and i'm, i'll, i've, i'd. */
    re = /(^|[^\w'\u2019.\-\/@])(i)(?=$|[\s,.!?;:)]|['\u2019](?:m|ll|ve|d)\b)/g;
    while ((m = re.exec(text))) add(m.index + m[1].length, "i", "I", "capitals");

    /* 4. Words: typos, the person's own typos, UK spelling, missing apostrophes. */
    re = /\b[A-Za-z]+\b/g;
    while ((m = re.exec(text))) {
      var w = m[0];
      var lw = w.toLowerCase();
      if (keepWords[lw]) continue;
      var fix = null, type = "typo", guess = false;
      if (userTypos[lw]) fix = userTypos[lw];
      else if (TYPOS[lw]) fix = TYPOS[lw];
      else if (UK[lw]) { fix = UK[lw]; type = "spelling"; }
      else if (APOS[lw] && !(lw === "im" && /^IM$/.test(w))) { fix = APOS[lw]; type = "apostrophe"; }
      if (!fix) continue;
      if (fix === "I'm" || fix === "I've") { add(m.index, w, fix, type, guess); continue; }
      fix = keepCase(w, fix);
      /* At the start of a sentence, the fix also gets a capital letter. */
      var head = text.slice(Math.max(0, m.index - 8), m.index);
      if (/[.?!]\s+$/.test(head) && !/(\be\.g|\bi\.e|\betc|\bno|\d)\.\s+$/i.test(head)) fix = fix[0].toUpperCase() + fix.slice(1);
      add(m.index, w, fix, type, guess);
    }

    /* 4b. The person's own typos that are more than one word. */
    Object.keys(userTypos).forEach(function (k) {
      if (k.indexOf(" ") < 0) return;
      var pr = new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ +/g, "\\s+") + "\\b", "gi");
      var pm;
      while ((pm = pr.exec(text))) add(pm.index, pm[0], userTypos[k], "typo");
    });

    /* 5. your / you're in the common phrases. */
    re = /\b([Yy])our (welcome|well|right|correct|free|around|able|happy|interested|available|still|going|not|very|so|sure|in luck)\b/g;
    while ((m = re.exec(text))) add(m.index, m[0], m[1] + "ou're " + m[2], "your/you're");

    /* 6. a before a vowel sound. */
    re = /\b([Aa]) ([aeiouAEIOU][a-z]+)\b/g;
    while ((m = re.exec(text))) {
      if (/^(one|once|eu|uni|use|usu|ewe|ufo|uk|ura|uro|utili|ubiq|uti)/i.test(m[2])) continue;
      add(m.index, m[0], m[1] + "n " + m[2], "grammar");
    }

    /* 7. The same word twice ("the the"). "had had" and "that that" can be correct. */
    re = /\b([A-Za-z]+) \1\b/gi;
    while ((m = re.exec(text))) {
      if (/^(had|that|is|very|so|bye|no|yes|ha|well)$/i.test(m[1])) continue;
      add(m.index, m[0], m[1], "doubled word");
    }

    /* 8. Missing space after a comma or full stop between words. */
    re = /([a-z]{2,})([,])([A-Za-z]{2,})/g;
    while ((m = re.exec(text))) add(m.index, m[0], m[1] + m[2] + " " + m[3], "space");
    re = /([a-z]{2,})\.([A-Z][a-z]+)/g;
    while ((m = re.exec(text))) add(m.index, m[0], m[1] + ". " + m[2], "space");

    /* 9. Capital letter after a full stop, ? or ! that ends a sentence. */
    re = /([.?!]) ([a-z])(?=[a-z]* )/g;
    while ((m = re.exec(text))) {
      var before = text.slice(Math.max(0, m.index - 6), m.index);
      if (m[1] === "." && /(\be\.g|\bi\.e|\betc|\bvs|\bapprox|\bno|\bmr|\bmrs|\bdr|\d)$/i.test(before)) continue;
      add(m.index + 2, m[2], m[2].toUpperCase(), "capitals");
    }

    edits.sort(function (a, b) { return a.start - b.start; });
    /* Drop edits that overlap an earlier one. */
    var out = [];
    var end = -1;
    edits.forEach(function (e) {
      if (e.start >= end) { out.push(e); end = e.start + e.find.length; }
    });
    return out;
  };
})(typeof self !== "undefined" ? self : this);
