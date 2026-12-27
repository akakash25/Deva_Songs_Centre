/* Tamil Unicode -> Tanglish Transliteration Engine
 * Converts Tamil script lyrics (from LRCLIB or user-pasted .lrc files) into
 * readable phonetic Tanglish on the fly. Non-Tamil text passes through unchanged.
 */
window.TamilTranslit = (() => {
  'use strict';

  const TAMIL_RANGE = /[\u0B80-\u0BFF]/;

  const VOWELS = {
    '\u0B85': 'a',   // அ
    '\u0B86': 'aa',  // ஆ
    '\u0B87': 'i',   // இ
    '\u0B88': 'ee',  // ஈ
    '\u0B89': 'u',   // உ
    '\u0B8A': 'oo',  // ஊ
    '\u0B8E': 'e',   // எ
    '\u0B8F': 'ae',  // ஏ
    '\u0B90': 'ai',  // ஐ
    '\u0B92': 'o',   // ஒ
    '\u0B93': 'o',   // ஓ
    '\u0B94': 'au'   // ஔ
  };

  const VOWEL_SIGNS = {
    '\u0BBE': 'aa',  // ா
    '\u0BBF': 'i',   // ி
    '\u0BC0': 'ee',  // ீ
    '\u0BC1': 'u',   // ு
    '\u0BC2': 'oo',  // ூ
    '\u0BC6': 'e',   // ெ
    '\u0BC7': 'e',   // ே
    '\u0BC8': 'ai',  // ை
    '\u0BCA': 'o',   // ொ
    '\u0BCB': 'o',   // ோ
    '\u0BCC': 'au',  // ௌ
    '\u0BD7': 'au'   // ௗ
  };

  const PULLI = '\u0BCD';
  const AYTHAM = '\u0B83';

  // Base consonant sounds (word-initial / geminated default)
  const CONSONANTS = {
    '\u0B95': 'k',   // க
    '\u0B99': 'ng',  // ங
    '\u0B9A': 's',   // ச
    '\u0B9E': 'nj',  // ஞ
    '\u0B9F': 't',   // ட
    '\u0BA3': 'n',   // ண
    '\u0BA4': 'th',  // த
    '\u0BA8': 'n',   // ந
    '\u0BA9': 'n',   // ன
    '\u0BAA': 'p',   // ப
    '\u0BAE': 'm',   // ம
    '\u0BAF': 'y',   // ய
    '\u0BB0': 'r',   // ர
    '\u0BB1': 'r',   // ற
    '\u0BB2': 'l',   // ல
    '\u0BB3': 'l',   // ள
    '\u0BB4': 'zh',  // ழ
    '\u0BB5': 'v',   // வ
    // Grantha
    '\u0B9C': 'j',   // ஜ
    '\u0BB6': 'sh',  // ஶ
    '\u0BB7': 'sh',  // ஷ
    '\u0BB8': 's',   // ஸ
    '\u0BB9': 'h'    // ஹ
  };

  // Post-nasal voiced softening (ng+k -> nga/ga, nj+ch -> nja, n+t -> nd, n+th -> ndh, m+p -> mb)
  const POST_NASAL = {
    '\u0B95': 'g',
    '\u0B9A': 'j',
    '\u0B9F': 'd',
    '\u0BA4': 'dh',
    '\u0BAA': 'b',
    '\u0BB1': 'dr'
  };

  // Intervocalic softening for single stops
  const INTERVOCALIC = {
    '\u0B95': 'g',
    '\u0B9F': 'd',
    '\u0BA4': 'dh',
    '\u0BAA': 'b'
  };

  const NASALS = new Set(['\u0B99', '\u0B9E', '\u0BA3', '\u0BA8', '\u0BA9', '\u0BAE']);
  const PURE_VOWEL_CHARS = new Set([...Object.keys(VOWELS), ...Object.keys(VOWEL_SIGNS)]);

  function hasTamil(text) {
    return TAMIL_RANGE.test(String(text || ''));
  }

  function isTamilLetter(ch) {
    return Boolean(ch && (VOWELS[ch] || CONSONANTS[ch] || ch === AYTHAM));
  }

  function transliterateWord(word) {
    // Handle common special ligature ஸ்ரீ -> sree
    word = word.replace(/\u0BB8\u0BCD\u0BB0\u0BC0/g, 'sree').replace(/\u0BB6\u0BCD\u0BB0\u0BC0/g, 'sree');
    // Handle க்ஷ -> ksh
    let out = '';
    const chars = Array.from(word);
    let prevType = 'start'; // start | vowel | consonant_stop | nasal | other_cons
    let prevCons = '';

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const next = chars[i + 1];
      const afterNext = chars[i + 2];

      // க்ஷ special
      if (ch === '\u0B95' && next === PULLI && afterNext === '\u0BB7') {
        out += 'ksh';
        prevType = 'consonant_stop';
        prevCons = '\u0BB7';
        i += 2;
        if (chars[i + 1] === PULLI) {
          i += 1;
        } else if (chars[i + 1] && VOWEL_SIGNS[chars[i + 1]]) {
          out += VOWEL_SIGNS[chars[i + 1]];
          prevType = 'vowel';
          i += 1;
        } else {
          out += 'a';
          prevType = 'vowel';
        }
        continue;
      }

      // ற்ற -> tr
      if (ch === '\u0BB1' && next === PULLI && afterNext === '\u0BB1') {
        out += 't';
        prevType = 'consonant_stop';
        prevCons = '\u0BB1';
        i += 1; // let next loop consume second ற as 'r'
        continue;
      }

      // ன்ற -> ndr
      if (ch === '\u0BA9' && next === PULLI && afterNext === '\u0BB1') {
        out += 'nd';
        prevType = 'nasal';
        prevCons = '\u0BA9';
        i += 1;
        continue;
      }

      // ச்ச -> ch
      if (ch === '\u0B9A' && next === PULLI && afterNext === '\u0B9A') {
        out += 'ch';
        i += 2;
        if (chars[i + 1] === PULLI) {
          i += 1;
        } else if (chars[i + 1] && VOWEL_SIGNS[chars[i + 1]]) {
          out += VOWEL_SIGNS[chars[i + 1]];
          prevType = 'vowel';
          i += 1;
        } else {
          out += 'a';
          prevType = 'vowel';
        }
        continue;
      }

      // த்த -> th (cleaner Tanglish than thth)
      if (ch === '\u0BA4' && next === PULLI && afterNext === '\u0BA4') {
        out += 'th';
        i += 2;
        if (chars[i + 1] === PULLI) {
          i += 1;
        } else if (chars[i + 1] && VOWEL_SIGNS[chars[i + 1]]) {
          out += VOWEL_SIGNS[chars[i + 1]];
          prevType = 'vowel';
          i += 1;
        } else {
          out += 'a';
          prevType = 'vowel';
        }
        continue;
      }

      // ங்க -> ng (avoid ngg)
      if (ch === '\u0B99' && next === PULLI && afterNext === '\u0B95') {
        out += 'ng';
        i += 2;
        if (chars[i + 1] === PULLI) {
          i += 1;
        } else if (chars[i + 1] && VOWEL_SIGNS[chars[i + 1]]) {
          out += VOWEL_SIGNS[chars[i + 1]];
          prevType = 'vowel';
          i += 1;
        } else {
          out += 'a';
          prevType = 'vowel';
        }
        continue;
      }

      // ஞ்ச -> nj (avoid njj)
      if (ch === '\u0B9E' && next === PULLI && afterNext === '\u0B9A') {
        out += 'nj';
        i += 2;
        if (chars[i + 1] === PULLI) {
          i += 1;
        } else if (chars[i + 1] && VOWEL_SIGNS[chars[i + 1]]) {
          out += VOWEL_SIGNS[chars[i + 1]];
          prevType = 'vowel';
          i += 1;
        } else {
          out += 'a';
          prevType = 'vowel';
        }
        continue;
      }

      if (VOWELS[ch]) {
        out += VOWELS[ch];
        prevType = 'vowel';
        prevCons = '';
        continue;
      }

      if (ch === AYTHAM) {
        out += 'k';
        prevType = 'other_cons';
        continue;
      }

      if (CONSONANTS[ch]) {
        let sound = CONSONANTS[ch];
        const isPure = next === PULLI;
        const isGeminated = (prevCons === ch && prevType === 'consonant_stop');
        const nextIsSameCons = isPure && afterNext === ch;

        if (isGeminated || nextIsSameCons) {
          if (ch === '\u0B9A') sound = 'ch';
          else sound = CONSONANTS[ch];
        } else if (prevType === 'nasal' && POST_NASAL[ch]) {
          // Avoid duplicating 'n' + 'g' etc.
          if (prevCons === '\u0B99' && ch === '\u0B95') sound = 'g';
          else if (prevCons === '\u0B9E' && ch === '\u0B9A') sound = 'j';
          else sound = POST_NASAL[ch];
        } else if (prevType === 'vowel' && !isPure && INTERVOCALIC[ch]) {
          // Soften single medial stops like aka -> aga, atha -> adha, apa -> aba
          sound = INTERVOCALIC[ch];
        } else if (prevType === 'start' && ch === '\u0B9A' && (next === '\u0BBF' || next === '\u0BC0' || next === '\u0BC6' || next === '\u0BC7')) {
          sound = 's';
        }

        // Pulli consonant at end of word or before another consonant
        if (isPure) {
          // Word-final ம/ன/ண/ல/ள/ர stays crisp
          if (ch === '\u0B95' && nextIsSameCons) out += 'k';
          else if (ch === '\u0B9A' && !nextIsSameCons && prevType === 'vowel') out += 's';
          else out += sound;
          prevType = NASALS.has(ch) ? 'nasal' : 'consonant_stop';
          prevCons = ch;
          i += 1; // skip pulli
          continue;
        }

        // Consonant with explicit vowel sign
        if (next && VOWEL_SIGNS[next]) {
          out += sound + VOWEL_SIGNS[next];
          prevType = 'vowel';
          prevCons = '';
          i += 1; // skip vowel sign
          continue;
        }

        // Consonant with inherent 'a'
        out += sound + 'a';
        prevType = 'vowel';
        prevCons = '';
        continue;
      }

      if (VOWEL_SIGNS[ch]) {
        out += VOWEL_SIGNS[ch];
        prevType = 'vowel';
        continue;
      }

      if (ch === PULLI) {
        continue;
      }

      out += ch;
      if (!isTamilLetter(ch)) {
        prevType = 'start';
        prevCons = '';
      }
    }

    // Capitalize first letter if sentence starts cleanly? Leave lowercase-friendly except I/line start handled outside
    return out;
  }

  function capitalizeLine(line) {
    return line.replace(/^(\s*(?:\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*)?)([a-z])/, (_, pre, c) => pre + c.toUpperCase());
  }

  function toTanglish(text) {
    if (!text) return '';
    const str = String(text);
    if (!hasTamil(str)) return str;

    return str.split('\n').map(rawLine => {
      // Preserve LRC timestamps like [01:23.45]
      const converted = rawLine.replace(/[\u0B80-\u0BFF]+/g, token => transliterateWord(token));
      return capitalizeLine(converted);
    }).join('\n');
  }

  return { hasTamil, toTanglish };
})();
