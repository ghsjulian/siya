// Banglish, Bangla ar Hindi command ke sohoj English command e bodlano.
// Jeta command na, seta jemon chhilo temon thake.

// bola nam -> English nam
const NAMES: [RegExp, string][] = [
  [/ফাইল ম্যানেজার|फ़ाइल मैनेजर|फाइल मैनेजर/g, "file manager"],
  [/ক্রোম|क्रोम/g, "chrome"],
  [/ফায়ারফক্স/g, "firefox"],
  [/ক্যালকুলেটর|कैलकुलेटर/g, "calculator"],
  [/টার্মিনাল|टर्मिनल/g, "terminal"],
  [/সেটিংস|सेटिंग्स/g, "settings"],
  [/ইউটিউব|यूट्यूब/g, "youtube"],
  [/ডাউনলোডস?|डाउनलोड्स?/g, "downloads"],
  [/ডকুমেন্টস?|डॉक्यूमेंट्स?/g, "documents"],
  [/ডেস্কটপ|डेस्कटॉप/g, "desktop"],
  [/ফোল্ডার|फ़ोल्डर|फोल्डर/g, "folder"],
];

// shurur dak ar onurodh baad: "hey siya, please ..."
const FILLER = /^(?:(?:hey|ok|okay)\s+)?(?:(?:siya|সিয়া|सिया)[\s,]+)?(?:(?:please|can you|could you|will you|ektu|একটু|ज़रा)\s+)*/i;

const RULES: [RegExp, string][] = [
  // scroll
  [/^(?:(?:niche|নিচে|नीचे)(?:r dike|র দিকে)?\s+)(?:scroll|স্ক্রল|स्क्रॉल)(?:\s+(?:koro|করো|करो))?$/i, "scroll down"],
  [/^(?:scroll|স্ক্রল|स्क्रॉल)\s+(?:kore\s+)?(?:niche|নিচে|नीचे)(?:\s+(?:jaw|jao|যাও|जाओ|koro|করো|करो))?$/i, "scroll down"],
  [/^(?:(?:upore|উপরে|ऊपर)(?:r dike|র দিকে)?\s+)(?:scroll|স্ক্রল|स्क्रॉल)(?:\s+(?:koro|করো|करो))?$/i, "scroll up"],
  [/^(?:scroll|স্ক্রল|स्क्रॉल)\s+(?:kore\s+)?(?:upore|উপরে|ऊपर)(?:\s+(?:jaw|jao|যাও|जाओ|koro|করো|करो))?$/i, "scroll up"],
  [/^(?:scroll|স্ক্রল|स्क्रॉल)\s+(?:koro|করো|करो)$/i, "scroll down"],
  // window bondho
  [/^(?:ei\s+|এই\s+)?(?:window|উইন্ডো)(?:\s*ta|\s*টা)?\s+(?:bondho|close|বন্ধ)\s+(?:koro|করো|daw|dao|দাও)$/i, "close window"],
  // click
  [/^(.+?)(?:\s+(?:e|a|te|par)|\s*(?:এ|তে|पर))\s+(?:double|ডাবল)\s*(?:click|ক্লিক)\s+(?:koro|করো|daw|করে দাও|करो)$/i, "double click $1"],
  [/^(.+?)(?:\s+(?:e|a|te|par)|\s*(?:এ|তে|पर))\s+(?:click|ক্লিক|क्लिक)\s+(?:koro|করো|daw|করে দাও|करो)$/i, "click $1"],
  // lekha
  [/^(?:likho|type koro|লিখো|লেখো|টাইপ করো|लिखो)\s+(.+)$/i, "type $1"],
  // kholo / jao
  [/^(.+?)(?:\s+(?:ta|a|e|te))?\s+(?:jaw|jao|jaao|kholo|khulo|khule daw|khule dao|open koro|open kore daw|chalu koro)$/i, "open $1"],
  [/^(.+?)(?:\s*(?:টা|টি))?(?:\s*(?:এ|তে))?\s+(?:যাও|খোলো|খুলো|খুলে দাও|ওপেন করো|চালু করো|खोलो|खोल दो|पर जाओ|में जाओ)$/i, "open $1"],
];

export const normalizeCommand = (input: string): string => {
  let text = input.trim().replace(/[.!?।]+$/, "").replace(/\s+/g, " ");
  text = text.replace(FILLER, "");
  for (const [pattern, name] of NAMES) text = text.replace(pattern, name);
  for (const [pattern, replacement] of RULES) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  return text;
};
