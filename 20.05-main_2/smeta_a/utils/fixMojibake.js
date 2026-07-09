function fixMojibake(str) {
  if (!str || typeof str !== 'string') return str;
  try {
    const latin1Buffer = Buffer.from(str, 'latin1');
    const utf8String = latin1Buffer.toString('utf8');
    if (!utf8String.includes('') && /[А-Яа-я]/.test(utf8String)) {
      return utf8String;
    }
  } catch (e) {
    // ignore
  }
  return str;
}

module.exports = fixMojibake;
