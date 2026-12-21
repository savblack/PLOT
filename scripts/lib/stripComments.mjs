// Comments are not colours: "issue #1874" reads as the hex #1874. Walk the text
// once and drop block comments and // line comments, but not inside a string
// (accept="image/*" is not a comment, nor is a URL). A ' or " string ends at the
// line break, so a stray apostrophe in JSX text cannot run on. When in doubt a
// comment is kept, which only ever counts more, never hides a real colour.
export const stripComments = (text) => {
  let out = '';
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += n ?? ''; i++; }
      else if (c === quote || (c === '\n' && quote !== '`')) quote = '';
      continue;
    }
    if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    if (c === '/' && n === '/' && (i === 0 || /[\s;{}(),]/.test(text[i - 1]))) {
      const end = text.indexOf('\n', i);
      i = end < 0 ? text.length : end - 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    out += c;
  }
  return out;
};
