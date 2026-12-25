export interface WindowsVoiceDescriptor {
  name: string;
  lang: string;
  localService: boolean;
  default?: boolean;
}

export interface CountryLocaleProfile {
  countryCode: string;
  primaryLocale: string;
  acceptLanguageHeader: string;
  navigatorLanguages: string[];
  windowsVoices: WindowsVoiceDescriptor[];
}

function makeVoicesForLocale(primaryLocale: string): WindowsVoiceDescriptor[] {
  const lower = primaryLocale.toLowerCase();
  const lang = lower.split('-')[0];

  const VOICE_CATALOG: Record<string, WindowsVoiceDescriptor[]> = {
    'en-us': [
      { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true, default: true },
      { name: 'Microsoft Zira - English (United States)', lang: 'en-US', localService: true },
      { name: 'Microsoft Mark - English (United States)', lang: 'en-US', localService: true },
    ],
    'en-gb': [
      { name: 'Microsoft George - English (United Kingdom)', lang: 'en-GB', localService: true, default: true },
      { name: 'Microsoft Hazel - English (United Kingdom)', lang: 'en-GB', localService: true },
      { name: 'Microsoft Susan - English (United Kingdom)', lang: 'en-GB', localService: true },
    ],
    'en-ca': [
      { name: 'Microsoft Richard - English (Canada)', lang: 'en-CA', localService: true, default: true },
      { name: 'Microsoft Linda - English (Canada)', lang: 'en-CA', localService: true },
    ],
    'en-au': [
      { name: 'Microsoft James - English (Australia)', lang: 'en-AU', localService: true, default: true },
      { name: 'Microsoft Catherine - English (Australia)', lang: 'en-AU', localService: true },
    ],
    'de-de': [
      { name: 'Microsoft Stefan - German (Germany)', lang: 'de-DE', localService: true, default: true },
      { name: 'Microsoft Hedda - German (Germany)', lang: 'de-DE', localService: true },
      { name: 'Microsoft Katja - German (Germany)', lang: 'de-DE', localService: true },
    ],
    'de-at': [
      { name: 'Microsoft Michael - German (Austria)', lang: 'de-AT', localService: true, default: true },
      { name: 'Microsoft Stefan - German (Germany)', lang: 'de-DE', localService: true },
    ],
    'de-ch': [
      { name: 'Microsoft Karsten - German (Switzerland)', lang: 'de-CH', localService: true, default: true },
      { name: 'Microsoft Stefan - German (Germany)', lang: 'de-DE', localService: true },
    ],
    'fr-fr': [
      { name: 'Microsoft Paul - French (France)', lang: 'fr-FR', localService: true, default: true },
      { name: 'Microsoft Julie - French (France)', lang: 'fr-FR', localService: true },
      { name: 'Microsoft Hortense - French (France)', lang: 'fr-FR', localService: true },
    ],
    'fr-ca': [
      { name: 'Microsoft Claude - French (Canada)', lang: 'fr-CA', localService: true, default: true },
      { name: 'Microsoft Caroline - French (Canada)', lang: 'fr-CA', localService: true },
    ],
    'es-es': [
      { name: 'Microsoft Pablo - Spanish (Spain)', lang: 'es-ES', localService: true, default: true },
      { name: 'Microsoft Helena - Spanish (Spain)', lang: 'es-ES', localService: true },
      { name: 'Microsoft Laura - Spanish (Spain)', lang: 'es-ES', localService: true },
    ],
    'es-mx': [
      { name: 'Microsoft Raul - Spanish (Mexico)', lang: 'es-MX', localService: true, default: true },
      { name: 'Microsoft Sabina - Spanish (Mexico)', lang: 'es-MX', localService: true },
    ],
    'pt-br': [
      { name: 'Microsoft Daniel - Portuguese (Brazil)', lang: 'pt-BR', localService: true, default: true },
      { name: 'Microsoft Maria - Portuguese (Brazil)', lang: 'pt-BR', localService: true },
    ],
    'pt-pt': [
      { name: 'Microsoft Helia - Portuguese (Portugal)', lang: 'pt-PT', localService: true, default: true },
    ],
    'it-it': [
      { name: 'Microsoft Cosimo - Italian (Italy)', lang: 'it-IT', localService: true, default: true },
      { name: 'Microsoft Elsa - Italian (Italy)', lang: 'it-IT', localService: true },
    ],
    'nl-nl': [
      { name: 'Microsoft Frank - Dutch (Netherlands)', lang: 'nl-NL', localService: true, default: true },
    ],
    'nl-be': [
      { name: 'Microsoft Bart - Dutch (Belgium)', lang: 'nl-BE', localService: true, default: true },
      { name: 'Microsoft Frank - Dutch (Netherlands)', lang: 'nl-NL', localService: true },
    ],
    'pl-pl': [
      { name: 'Microsoft Adam - Polish (Poland)', lang: 'pl-PL', localService: true, default: true },
      { name: 'Microsoft Paulina - Polish (Poland)', lang: 'pl-PL', localService: true },
    ],
    'ru-ru': [
      { name: 'Microsoft Pavel - Russian (Russia)', lang: 'ru-RU', localService: true, default: true },
      { name: 'Microsoft Irina - Russian (Russia)', lang: 'ru-RU', localService: true },
    ],
    'ja-jp': [
      { name: 'Microsoft Ichiro - Japanese (Japan)', lang: 'ja-JP', localService: true, default: true },
      { name: 'Microsoft Ayumi - Japanese (Japan)', lang: 'ja-JP', localService: true },
      { name: 'Microsoft Haruka - Japanese (Japan)', lang: 'ja-JP', localService: true },
    ],
    'ko-kr': [
      { name: 'Microsoft Heami - Korean (Korea)', lang: 'ko-KR', localService: true, default: true },
    ],
    'zh-cn': [
      { name: 'Microsoft Kangkang - Chinese (Simplified, PRC)', lang: 'zh-CN', localService: true, default: true },
      { name: 'Microsoft Huihui - Chinese (Simplified, PRC)', lang: 'zh-CN', localService: true },
      { name: 'Microsoft Yaoyao - Chinese (Simplified, PRC)', lang: 'zh-CN', localService: true },
    ],
    'zh-tw': [
      { name: 'Microsoft Zhiwei - Chinese (Traditional, Taiwan)', lang: 'zh-TW', localService: true, default: true },
      { name: 'Microsoft Hanhan - Chinese (Traditional, Taiwan)', lang: 'zh-TW', localService: true },
    ],
    'zh-hk': [
      { name: 'Microsoft Danny - Chinese (Traditional, Hong Kong S.A.R.)', lang: 'zh-HK', localService: true, default: true },
      { name: 'Microsoft Tracy - Chinese (Traditional, Hong Kong S.A.R.)', lang: 'zh-HK', localService: true },
    ],
    'tr-tr': [
      { name: 'Microsoft Tolga - Turkish (Turkey)', lang: 'tr-TR', localService: true, default: true },
    ],
    'ar-sa': [
      { name: 'Microsoft Naayf - Arabic (Saudi Arabia)', lang: 'ar-SA', localService: true, default: true },
    ],
    'ar-eg': [
      { name: 'Microsoft Hoda - Arabic (Egypt)', lang: 'ar-EG', localService: true, default: true },
    ],
    'hi-in': [
      { name: 'Microsoft Hemant - Hindi (India)', lang: 'hi-IN', localService: true, default: true },
      { name: 'Microsoft Kalpana - Hindi (India)', lang: 'hi-IN', localService: true },
      { name: 'Microsoft Ravi - English (India)', lang: 'en-IN', localService: true },
    ],
    'en-in': [
      { name: 'Microsoft Ravi - English (India)', lang: 'en-IN', localService: true, default: true },
      { name: 'Microsoft Heera - English (India)', lang: 'en-IN', localService: true },
    ],
    'sv-se': [
      { name: 'Microsoft Bengt - Swedish (Sweden)', lang: 'sv-SE', localService: true, default: true },
    ],
    'nb-no': [
      { name: 'Microsoft Jon - Norwegian (Norway)', lang: 'nb-NO', localService: true, default: true },
    ],
    'da-dk': [
      { name: 'Microsoft Helle - Danish (Denmark)', lang: 'da-DK', localService: true, default: true },
    ],
    'fi-fi': [
      { name: 'Microsoft Heidi - Finnish (Finland)', lang: 'fi-FI', localService: true, default: true },
    ],
    'vi-vn': [
      { name: 'Microsoft An - Vietnamese (Vietnam)', lang: 'vi-VN', localService: true, default: true },
    ],
    'th-th': [
      { name: 'Microsoft Pattara - Thai (Thailand)', lang: 'th-TH', localService: true, default: true },
    ],
    'id-id': [
      { name: 'Microsoft Andika - Indonesian (Indonesia)', lang: 'id-ID', localService: true, default: true },
    ],
    'ms-my': [
      { name: 'Microsoft Rizwan - Malay (Malaysia)', lang: 'ms-MY', localService: true, default: true },
    ],
    'he-il': [
      { name: 'Microsoft Asaf - Hebrew (Israel)', lang: 'he-IL', localService: true, default: true },
    ],
    'el-gr': [
      { name: 'Microsoft Stefanos - Greek (Greece)', lang: 'el-GR', localService: true, default: true },
    ],
    'cs-cz': [
      { name: 'Microsoft Jakub - Czech (Czechia)', lang: 'cs-CZ', localService: true, default: true },
    ],
    'ro-ro': [
      { name: 'Microsoft Andrei - Romanian (Romania)', lang: 'ro-RO', localService: true, default: true },
    ],
    'hu-hu': [
      { name: 'Microsoft Szabolcs - Hungarian (Hungary)', lang: 'hu-HU', localService: true, default: true },
    ],
    'sk-sk': [
      { name: 'Microsoft Filip - Slovak (Slovakia)', lang: 'sk-SK', localService: true, default: true },
    ],
    'bg-bg': [
      { name: 'Microsoft Ivan - Bulgarian (Bulgaria)', lang: 'bg-BG', localService: true, default: true },
    ],
    'hr-hr': [
      { name: 'Microsoft Matej - Croatian (Croatia)', lang: 'hr-HR', localService: true, default: true },
    ],
    'sl-si': [
      { name: 'Microsoft Lado - Slovenian (Slovenia)', lang: 'sl-SI', localService: true, default: true },
    ],
  };

  if (VOICE_CATALOG[lower]) {
    return VOICE_CATALOG[lower];
  }
  if (lang === 'en') {
    return VOICE_CATALOG['en-us'];
  }
  if (lang === 'es') {
    return VOICE_CATALOG['es-mx'];
  }
  if (lang === 'fr') {
    return VOICE_CATALOG['fr-fr'];
  }
  if (lang === 'ar') {
    return VOICE_CATALOG['ar-sa'];
  }
  if (lang === 'pt') {
    return VOICE_CATALOG['pt-br'];
  }
  if (lang === 'de') {
    return VOICE_CATALOG['de-de'];
  }
  // Realistic localized Windows Speech voice + fallback English voice
  return [
    { name: `Microsoft Desktop Voice (${primaryLocale})`, lang: primaryLocale, localService: true, default: true },
    { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true },
  ];
}

// Tuple format: [primaryLocale, acceptLanguageHeader]
const RAW_COUNTRY_LOCALE_ENTRIES: Record<string, [string, string]> = {
  AD: ['ca-AD', 'ca-AD,ca;q=0.9,es;q=0.8,fr;q=0.7,en;q=0.6'],
  AE: ['ar-AE', 'ar-AE,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  AF: ['fa-AF', 'fa-AF,fa;q=0.9,ps;q=0.8,en;q=0.7'],
  AG: ['en-AG', 'en-AG,en-GB;q=0.9,en;q=0.8'],
  AI: ['en-AI', 'en-AI,en-GB;q=0.9,en;q=0.8'],
  AL: ['sq-AL', 'sq-AL,sq;q=0.9,en-US;q=0.8,en;q=0.7'],
  AM: ['hy-AM', 'hy-AM,hy;q=0.9,ru;q=0.8,en;q=0.7'],
  AO: ['pt-AO', 'pt-AO,pt;q=0.9,en;q=0.7'],
  AQ: ['en-US', 'en-US,en;q=0.9'],
  AR: ['es-AR', 'es-AR,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  AS: ['en-AS', 'en-AS,en-US;q=0.9,en;q=0.8'],
  AT: ['de-AT', 'de-AT,de;q=0.9,en-US;q=0.8,en;q=0.7'],
  AU: ['en-AU', 'en-AU,en-GB;q=0.9,en;q=0.8'],
  AW: ['nl-AW', 'nl-AW,nl;q=0.9,pap;q=0.8,en;q=0.7'],
  AX: ['sv-AX', 'sv-AX,sv;q=0.9,fi;q=0.8,en;q=0.7'],
  AZ: ['az-AZ', 'az-AZ,az;q=0.9,tr;q=0.8,ru;q=0.7,en;q=0.6'],
  BA: ['bs-BA', 'bs-BA,bs;q=0.9,hr;q=0.8,sr;q=0.7,en;q=0.6'],
  BB: ['en-BB', 'en-BB,en-GB;q=0.9,en;q=0.8'],
  BD: ['bn-BD', 'bn-BD,bn;q=0.9,en-US;q=0.8,en;q=0.7'],
  BE: ['fr-BE', 'fr-BE,nl-BE;q=0.9,fr;q=0.8,nl;q=0.7,en;q=0.6'],
  BF: ['fr-BF', 'fr-BF,fr;q=0.9,en;q=0.7'],
  BG: ['bg-BG', 'bg-BG,bg;q=0.9,en-US;q=0.8,en;q=0.7'],
  BH: ['ar-BH', 'ar-BH,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  BI: ['fr-BI', 'fr-BI,fr;q=0.9,rn;q=0.8,en;q=0.7'],
  BJ: ['fr-BJ', 'fr-BJ,fr;q=0.9,en;q=0.7'],
  BL: ['fr-BL', 'fr-BL,fr;q=0.9,en;q=0.7'],
  BM: ['en-BM', 'en-BM,en-GB;q=0.9,en;q=0.8'],
  BN: ['ms-BN', 'ms-BN,ms;q=0.9,en;q=0.8'],
  BO: ['es-BO', 'es-BO,es;q=0.9,en;q=0.7'],
  BQ: ['nl-BQ', 'nl-BQ,nl;q=0.9,en;q=0.8'],
  BR: ['pt-BR', 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'],
  BS: ['en-BS', 'en-BS,en-US;q=0.9,en;q=0.8'],
  BT: ['dz-BT', 'dz-BT,dz;q=0.9,en;q=0.8'],
  BV: ['nb-NO', 'nb-NO,nb;q=0.9,no;q=0.8,en;q=0.7'],
  BW: ['en-BW', 'en-BW,en-GB;q=0.9,en;q=0.8,tn;q=0.7'],
  BY: ['be-BY', 'be-BY,ru-BY;q=0.9,ru;q=0.8,en;q=0.7'],
  BZ: ['en-BZ', 'en-BZ,en;q=0.9,es;q=0.8'],
  CA: ['en-CA', 'en-CA,fr-CA;q=0.9,en-US;q=0.8,en;q=0.7'],
  CC: ['en-CC', 'en-CC,en-AU;q=0.9,en;q=0.8'],
  CD: ['fr-CD', 'fr-CD,fr;q=0.9,ln;q=0.8,en;q=0.7'],
  CF: ['fr-CF', 'fr-CF,fr;q=0.9,sg;q=0.8,en;q=0.7'],
  CG: ['fr-CG', 'fr-CG,fr;q=0.9,en;q=0.7'],
  CH: ['de-CH', 'de-CH,fr-CH;q=0.9,it-CH;q=0.8,de;q=0.7,en;q=0.6'],
  CI: ['fr-CI', 'fr-CI,fr;q=0.9,en;q=0.7'],
  CK: ['en-CK', 'en-CK,en-NZ;q=0.9,en;q=0.8'],
  CL: ['es-CL', 'es-CL,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  CM: ['fr-CM', 'fr-CM,en-CM;q=0.9,fr;q=0.8,en;q=0.7'],
  CN: ['zh-CN', 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7'],
  CO: ['es-CO', 'es-CO,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  CR: ['es-CR', 'es-CR,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  CU: ['es-CU', 'es-CU,es;q=0.9,en;q=0.7'],
  CV: ['pt-CV', 'pt-CV,pt;q=0.9,en;q=0.7'],
  CW: ['nl-CW', 'nl-CW,nl;q=0.9,pap;q=0.8,en;q=0.7'],
  CX: ['en-CX', 'en-CX,en-AU;q=0.9,en;q=0.8'],
  CY: ['el-CY', 'el-CY,tr-CY;q=0.9,el;q=0.8,en;q=0.7'],
  CZ: ['cs-CZ', 'cs-CZ,cs;q=0.9,en-US;q=0.8,en;q=0.7'],
  DE: ['de-DE', 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7'],
  DJ: ['fr-DJ', 'fr-DJ,ar-DJ;q=0.9,fr;q=0.8,en;q=0.7'],
  DK: ['da-DK', 'da-DK,da;q=0.9,en-US;q=0.8,en;q=0.7'],
  DM: ['en-DM', 'en-DM,en-GB;q=0.9,en;q=0.8'],
  DO: ['es-DO', 'es-DO,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  DZ: ['ar-DZ', 'ar-DZ,fr-DZ;q=0.9,ar;q=0.8,fr;q=0.7,en;q=0.6'],
  EC: ['es-EC', 'es-EC,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  EE: ['et-EE', 'et-EE,et;q=0.9,ru;q=0.8,en;q=0.7'],
  EG: ['ar-EG', 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  EH: ['ar-EH', 'ar-EH,ar;q=0.9,es;q=0.8,fr;q=0.7'],
  ER: ['ti-ER', 'ti-ER,ar-ER;q=0.9,en;q=0.7'],
  ES: ['es-ES', 'es-ES,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  ET: ['am-ET', 'am-ET,am;q=0.9,en;q=0.8'],
  FI: ['fi-FI', 'fi-FI,fi;q=0.9,sv-FI;q=0.8,en;q=0.7'],
  FJ: ['en-FJ', 'en-FJ,en;q=0.9,fj;q=0.8'],
  FK: ['en-FK', 'en-FK,en-GB;q=0.9,en;q=0.8'],
  FM: ['en-FM', 'en-FM,en-US;q=0.9,en;q=0.8'],
  FO: ['fo-FO', 'fo-FO,da-FO;q=0.9,en;q=0.8'],
  FR: ['fr-FR', 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7'],
  GA: ['fr-GA', 'fr-GA,fr;q=0.9,en;q=0.7'],
  GB: ['en-GB', 'en-GB,en-US;q=0.9,en;q=0.8'],
  GD: ['en-GD', 'en-GD,en-GB;q=0.9,en;q=0.8'],
  GE: ['ka-GE', 'ka-GE,ka;q=0.9,en-US;q=0.8,en;q=0.7'],
  GF: ['fr-GF', 'fr-GF,fr;q=0.9,en;q=0.7'],
  GG: ['en-GG', 'en-GG,en-GB;q=0.9,en;q=0.8'],
  GH: ['en-GH', 'en-GH,en-GB;q=0.9,en;q=0.8'],
  GI: ['en-GI', 'en-GI,en-GB;q=0.9,es;q=0.8,en;q=0.7'],
  GL: ['kl-GL', 'kl-GL,da-GL;q=0.9,en;q=0.8'],
  GM: ['en-GM', 'en-GM,en-GB;q=0.9,en;q=0.8'],
  GN: ['fr-GN', 'fr-GN,fr;q=0.9,en;q=0.7'],
  GP: ['fr-GP', 'fr-GP,fr;q=0.9,en;q=0.7'],
  GQ: ['es-GQ', 'es-GQ,fr-GQ;q=0.9,pt;q=0.8,en;q=0.7'],
  GR: ['el-GR', 'el-GR,el;q=0.9,en-US;q=0.8,en;q=0.7'],
  GS: ['en-GS', 'en-GS,en-GB;q=0.9,en;q=0.8'],
  GT: ['es-GT', 'es-GT,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  GU: ['en-GU', 'en-GU,en-US;q=0.9,en;q=0.8'],
  GW: ['pt-GW', 'pt-GW,pt;q=0.9,en;q=0.7'],
  GY: ['en-GY', 'en-GY,en-GB;q=0.9,en;q=0.8'],
  HK: ['zh-HK', 'zh-HK,zh-TW;q=0.9,en-US;q=0.8,en;q=0.7'],
  HM: ['en-HM', 'en-HM,en-AU;q=0.9,en;q=0.8'],
  HN: ['es-HN', 'es-HN,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  HR: ['hr-HR', 'hr-HR,hr;q=0.9,en-US;q=0.8,en;q=0.7'],
  HT: ['fr-HT', 'fr-HT,ht;q=0.9,fr;q=0.8,en;q=0.7'],
  HU: ['hu-HU', 'hu-HU,hu;q=0.9,en-US;q=0.8,en;q=0.7'],
  ID: ['id-ID', 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'],
  IE: ['en-IE', 'en-IE,en-GB;q=0.9,ga;q=0.8,en;q=0.7'],
  IL: ['he-IL', 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7'],
  IM: ['en-IM', 'en-IM,en-GB;q=0.9,en;q=0.8'],
  IN: ['en-IN', 'en-IN,hi-IN;q=0.9,en-US;q=0.8,en;q=0.7'],
  IO: ['en-IO', 'en-IO,en-GB;q=0.9,en;q=0.8'],
  IQ: ['ar-IQ', 'ar-IQ,ckb;q=0.9,ar;q=0.8,en;q=0.7'],
  IR: ['fa-IR', 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7'],
  IS: ['is-IS', 'is-IS,is;q=0.9,en-US;q=0.8,en;q=0.7'],
  IT: ['it-IT', 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7'],
  JE: ['en-JE', 'en-JE,en-GB;q=0.9,fr;q=0.8,en;q=0.7'],
  JM: ['en-JM', 'en-JM,en-GB;q=0.9,en;q=0.8'],
  JO: ['ar-JO', 'ar-JO,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  JP: ['ja-JP', 'ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7'],
  KE: ['en-KE', 'en-KE,sw-KE;q=0.9,en-GB;q=0.8,en;q=0.7'],
  KG: ['ky-KG', 'ky-KG,ru-KG;q=0.9,ru;q=0.8,en;q=0.7'],
  KH: ['km-KH', 'km-KH,km;q=0.9,en-US;q=0.8,en;q=0.7'],
  KI: ['en-KI', 'en-KI,en;q=0.9'],
  KM: ['ar-KM', 'ar-KM,fr-KM;q=0.9,en;q=0.7'],
  KN: ['en-KN', 'en-KN,en-GB;q=0.9,en;q=0.8'],
  KP: ['ko-KP', 'ko-KP,ko;q=0.9,en;q=0.7'],
  KR: ['ko-KR', 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7'],
  KW: ['ar-KW', 'ar-KW,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  KY: ['en-KY', 'en-KY,en-GB;q=0.9,en;q=0.8'],
  KZ: ['kk-KZ', 'kk-KZ,ru-KZ;q=0.9,ru;q=0.8,en;q=0.7'],
  LA: ['lo-LA', 'lo-LA,lo;q=0.9,en;q=0.8'],
  LB: ['ar-LB', 'ar-LB,fr-LB;q=0.9,en-US;q=0.8,en;q=0.7'],
  LC: ['en-LC', 'en-LC,en-GB;q=0.9,en;q=0.8'],
  LI: ['de-LI', 'de-LI,de-CH;q=0.9,de;q=0.8,en;q=0.7'],
  LK: ['si-LK', 'si-LK,ta-LK;q=0.9,en;q=0.8'],
  LR: ['en-LR', 'en-LR,en-US;q=0.9,en;q=0.8'],
  LS: ['en-LS', 'en-LS,st-LS;q=0.9,en;q=0.8'],
  LT: ['lt-LT', 'lt-LT,lt;q=0.9,en-US;q=0.8,en;q=0.7'],
  LU: ['fr-LU', 'fr-LU,de-LU;q=0.9,lb;q=0.8,en;q=0.7'],
  LV: ['lv-LV', 'lv-LV,lv;q=0.9,ru;q=0.8,en;q=0.7'],
  LY: ['ar-LY', 'ar-LY,ar;q=0.9,en;q=0.7'],
  MA: ['ar-MA', 'ar-MA,fr-MA;q=0.9,ar;q=0.8,fr;q=0.7,en;q=0.6'],
  MC: ['fr-MC', 'fr-MC,fr;q=0.9,en-US;q=0.8,en;q=0.7'],
  MD: ['ro-MD', 'ro-MD,ro;q=0.9,ru;q=0.8,en;q=0.7'],
  ME: ['sr-ME', 'sr-ME,sr;q=0.9,en-US;q=0.8,en;q=0.7'],
  MF: ['fr-MF', 'fr-MF,fr;q=0.9,en;q=0.8'],
  MG: ['fr-MG', 'fr-MG,mg;q=0.9,fr;q=0.8,en;q=0.7'],
  MH: ['en-MH', 'en-MH,en-US;q=0.9,en;q=0.8'],
  MK: ['mk-MK', 'mk-MK,mk;q=0.9,sq;q=0.8,en;q=0.7'],
  ML: ['fr-ML', 'fr-ML,fr;q=0.9,en;q=0.7'],
  MM: ['my-MM', 'my-MM,my;q=0.9,en-US;q=0.8,en;q=0.7'],
  MN: ['mn-MN', 'mn-MN,mn;q=0.9,en-US;q=0.8,en;q=0.7'],
  MO: ['zh-MO', 'zh-MO,zh-HK;q=0.9,pt-MO;q=0.8,en;q=0.7'],
  MP: ['en-MP', 'en-MP,en-US;q=0.9,en;q=0.8'],
  MQ: ['fr-MQ', 'fr-MQ,fr;q=0.9,en;q=0.7'],
  MR: ['ar-MR', 'ar-MR,fr-MR;q=0.9,ar;q=0.8,en;q=0.7'],
  MS: ['en-MS', 'en-MS,en-GB;q=0.9,en;q=0.8'],
  MT: ['mt-MT', 'mt-MT,en-MT;q=0.9,en-GB;q=0.8,en;q=0.7'],
  MU: ['en-MU', 'en-MU,fr-MU;q=0.9,en;q=0.8'],
  MV: ['dv-MV', 'dv-MV,dv;q=0.9,en;q=0.8'],
  MW: ['en-MW', 'en-MW,ny;q=0.9,en;q=0.8'],
  MX: ['es-MX', 'es-MX,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  MY: ['ms-MY', 'ms-MY,en-MY;q=0.9,zh;q=0.8,en;q=0.7'],
  MZ: ['pt-MZ', 'pt-MZ,pt;q=0.9,en;q=0.7'],
  NA: ['en-NA', 'en-NA,af;q=0.9,de;q=0.8,en;q=0.7'],
  NC: ['fr-NC', 'fr-NC,fr;q=0.9,en;q=0.7'],
  NE: ['fr-NE', 'fr-NE,fr;q=0.9,en;q=0.7'],
  NF: ['en-NF', 'en-NF,en-AU;q=0.9,en;q=0.8'],
  NG: ['en-NG', 'en-NG,en-GB;q=0.9,en;q=0.8'],
  NI: ['es-NI', 'es-NI,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  NL: ['nl-NL', 'nl-NL,nl;q=0.9,en-US;q=0.8,en;q=0.7'],
  NO: ['nb-NO', 'nb-NO,nb;q=0.9,no;q=0.8,en-US;q=0.7,en;q=0.6'],
  NP: ['ne-NP', 'ne-NP,ne;q=0.9,en-US;q=0.8,en;q=0.7'],
  NR: ['en-NR', 'en-NR,en-AU;q=0.9,en;q=0.8'],
  NU: ['en-NU', 'en-NU,en-NZ;q=0.9,en;q=0.8'],
  NZ: ['en-NZ', 'en-NZ,en-AU;q=0.9,en-GB;q=0.8,en;q=0.7'],
  OM: ['ar-OM', 'ar-OM,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  PA: ['es-PA', 'es-PA,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  PE: ['es-PE', 'es-PE,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  PF: ['fr-PF', 'fr-PF,fr;q=0.9,en;q=0.7'],
  PG: ['en-PG', 'en-PG,tpi;q=0.9,en;q=0.8'],
  PH: ['en-PH', 'en-PH,fil-PH;q=0.9,en-US;q=0.8,en;q=0.7'],
  PK: ['ur-PK', 'ur-PK,en-PK;q=0.9,ur;q=0.8,en;q=0.7'],
  PL: ['pl-PL', 'pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7'],
  PM: ['fr-PM', 'fr-PM,fr;q=0.9,en;q=0.7'],
  PN: ['en-PN', 'en-PN,en-GB;q=0.9,en;q=0.8'],
  PR: ['es-PR', 'es-PR,en-PR;q=0.9,es;q=0.8,en;q=0.7'],
  PS: ['ar-PS', 'ar-PS,ar;q=0.9,en;q=0.8'],
  PT: ['pt-PT', 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7'],
  PW: ['en-PW', 'en-PW,en-US;q=0.9,en;q=0.8'],
  PY: ['es-PY', 'es-PY,es;q=0.9,gn;q=0.8,en;q=0.7'],
  QA: ['ar-QA', 'ar-QA,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  RE: ['fr-RE', 'fr-RE,fr;q=0.9,en;q=0.7'],
  RO: ['ro-RO', 'ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7'],
  RS: ['sr-RS', 'sr-RS,sr;q=0.9,en-US;q=0.8,en;q=0.7'],
  RU: ['ru-RU', 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7'],
  RW: ['rw-RW', 'rw-RW,en-RW;q=0.9,fr-RW;q=0.8,en;q=0.7'],
  SA: ['ar-SA', 'ar-SA,ar;q=0.9,en-US;q=0.8,en;q=0.7'],
  SB: ['en-SB', 'en-SB,en;q=0.9'],
  SC: ['en-SC', 'en-SC,fr-SC;q=0.9,en;q=0.8'],
  SD: ['ar-SD', 'ar-SD,ar;q=0.9,en;q=0.8'],
  SE: ['sv-SE', 'sv-SE,sv;q=0.9,en-US;q=0.8,en;q=0.7'],
  SG: ['en-SG', 'en-SG,zh-SG;q=0.9,en-US;q=0.8,en;q=0.7'],
  SH: ['en-SH', 'en-SH,en-GB;q=0.9,en;q=0.8'],
  SI: ['sl-SI', 'sl-SI,sl;q=0.9,en-US;q=0.8,en;q=0.7'],
  SJ: ['nb-SJ', 'nb-SJ,nb-NO;q=0.9,no;q=0.8,en;q=0.7'],
  SK: ['sk-SK', 'sk-SK,sk;q=0.9,cs;q=0.8,en-US;q=0.7,en;q=0.6'],
  SL: ['en-SL', 'en-SL,en-GB;q=0.9,en;q=0.8'],
  SM: ['it-SM', 'it-SM,it;q=0.9,en;q=0.7'],
  SN: ['fr-SN', 'fr-SN,fr;q=0.9,wo;q=0.8,en;q=0.7'],
  SO: ['so-SO', 'so-SO,ar-SO;q=0.9,en;q=0.7'],
  SR: ['nl-SR', 'nl-SR,nl;q=0.9,en;q=0.8'],
  SS: ['en-SS', 'en-SS,ar;q=0.9,en;q=0.8'],
  ST: ['pt-ST', 'pt-ST,pt;q=0.9,en;q=0.7'],
  SV: ['es-SV', 'es-SV,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  SX: ['nl-SX', 'nl-SX,en-SX;q=0.9,en;q=0.8'],
  SY: ['ar-SY', 'ar-SY,ar;q=0.9,en;q=0.7'],
  SZ: ['en-SZ', 'en-SZ,ss;q=0.9,en;q=0.8'],
  TC: ['en-TC', 'en-TC,en-GB;q=0.9,en;q=0.8'],
  TD: ['fr-TD', 'fr-TD,ar-TD;q=0.9,fr;q=0.8,en;q=0.7'],
  TF: ['fr-TF', 'fr-TF,fr;q=0.9,en;q=0.7'],
  TG: ['fr-TG', 'fr-TG,fr;q=0.9,en;q=0.7'],
  TH: ['th-TH', 'th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7'],
  TJ: ['tg-TJ', 'tg-TJ,ru-TJ;q=0.9,ru;q=0.8,en;q=0.7'],
  TK: ['en-TK', 'en-TK,en-NZ;q=0.9,en;q=0.8'],
  TL: ['pt-TL', 'pt-TL,tet;q=0.9,en;q=0.8'],
  TM: ['tk-TM', 'tk-TM,ru-TM;q=0.9,ru;q=0.8,en;q=0.7'],
  TN: ['ar-TN', 'ar-TN,fr-TN;q=0.9,ar;q=0.8,fr;q=0.7,en;q=0.6'],
  TO: ['en-TO', 'en-TO,to;q=0.9,en;q=0.8'],
  TR: ['tr-TR', 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'],
  TT: ['en-TT', 'en-TT,en-GB;q=0.9,en;q=0.8'],
  TV: ['en-TV', 'en-TV,en;q=0.9'],
  TW: ['zh-TW', 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7'],
  TZ: ['sw-TZ', 'sw-TZ,en-TZ;q=0.9,en;q=0.8'],
  UA: ['uk-UA', 'uk-UA,uk;q=0.9,ru;q=0.8,en-US;q=0.7,en;q=0.6'],
  UG: ['en-UG', 'en-UG,sw-UG;q=0.9,en;q=0.8'],
  UM: ['en-UM', 'en-UM,en-US;q=0.9,en;q=0.8'],
  US: ['en-US', 'en-US,en;q=0.9'],
  UY: ['es-UY', 'es-UY,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  UZ: ['uz-UZ', 'uz-UZ,ru-UZ;q=0.9,uz;q=0.8,en;q=0.7'],
  VA: ['it-VA', 'it-VA,la;q=0.9,it;q=0.8,en;q=0.7'],
  VC: ['en-VC', 'en-VC,en-GB;q=0.9,en;q=0.8'],
  VE: ['es-VE', 'es-VE,es;q=0.9,en-US;q=0.8,en;q=0.7'],
  VG: ['en-VG', 'en-VG,en-GB;q=0.9,en;q=0.8'],
  VI: ['en-VI', 'en-VI,en-US;q=0.9,en;q=0.8'],
  VN: ['vi-VN', 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7'],
  VU: ['bi-VU', 'bi-VU,en-VU;q=0.9,fr-VU;q=0.8,en;q=0.7'],
  WF: ['fr-WF', 'fr-WF,fr;q=0.9,en;q=0.7'],
  WS: ['sm-WS', 'sm-WS,en-WS;q=0.9,en;q=0.8'],
  XK: ['sq-XK', 'sq-XK,sr-XK;q=0.9,sq;q=0.8,en;q=0.7'],
  YE: ['ar-YE', 'ar-YE,ar;q=0.9,en;q=0.7'],
  YT: ['fr-YT', 'fr-YT,fr;q=0.9,en;q=0.7'],
  ZA: ['en-ZA', 'en-ZA,af-ZA;q=0.9,zu-ZA;q=0.8,en-GB;q=0.7,en;q=0.6'],
  ZM: ['en-ZM', 'en-ZM,en-GB;q=0.9,en;q=0.8'],
  ZW: ['en-ZW', 'en-ZW,sn;q=0.9,en-GB;q=0.8,en;q=0.7'],
};

function parseLanguagesFromHeader(acceptHeader: string, primaryLocale: string): string[] {
  const langs = acceptHeader
    .split(',')
    .map((part) => part.split(';')[0].trim())
    .filter(Boolean);
  if (!langs.includes(primaryLocale)) {
    langs.unshift(primaryLocale);
  }
  return Array.from(new Set(langs));
}

export const GLOBAL_COUNTRY_LOCALES: Record<string, CountryLocaleProfile> = (() => {
  const out: Record<string, CountryLocaleProfile> = {};
  for (const [code, [primaryLocale, acceptLanguageHeader]] of Object.entries(RAW_COUNTRY_LOCALE_ENTRIES)) {
    out[code] = {
      countryCode: code,
      primaryLocale,
      acceptLanguageHeader,
      navigatorLanguages: parseLanguagesFromHeader(acceptLanguageHeader, primaryLocale),
      windowsVoices: makeVoicesForLocale(primaryLocale),
    };
  }
  return out;
})();

export function getCountryLocaleCount(): number {
  return Object.keys(GLOBAL_COUNTRY_LOCALES).length;
}

const TIMEZONE_TO_COUNTRY_FALLBACK: Array<[RegExp, string]> = [
  [/^Europe\/Berlin|^Europe\/Busingen/i, 'DE'],
  [/^Europe\/Vienna/i, 'AT'],
  [/^Europe\/Zurich/i, 'CH'],
  [/^Europe\/London/i, 'GB'],
  [/^Europe\/Dublin/i, 'IE'],
  [/^Europe\/Paris/i, 'FR'],
  [/^Europe\/Brussels/i, 'BE'],
  [/^Europe\/Amsterdam/i, 'NL'],
  [/^Europe\/Madrid|^Atlantic\/Canary/i, 'ES'],
  [/^Europe\/Rome/i, 'IT'],
  [/^Europe\/Lisbon|^Atlantic\/Madeira|^Atlantic\/Azores/i, 'PT'],
  [/^Europe\/Warsaw/i, 'PL'],
  [/^Europe\/Prague/i, 'CZ'],
  [/^Europe\/Stockholm/i, 'SE'],
  [/^Europe\/Oslo/i, 'NO'],
  [/^Europe\/Copenhagen/i, 'DK'],
  [/^Europe\/Helsinki/i, 'FI'],
  [/^Europe\/Athens/i, 'GR'],
  [/^Europe\/Bucharest/i, 'RO'],
  [/^Europe\/Budapest/i, 'HU'],
  [/^Europe\/Kiev|^Europe\/Kyiv/i, 'UA'],
  [/^Europe\/Moscow/i, 'RU'],
  [/^Europe\/Istanbul|^Asia\/Istanbul/i, 'TR'],
  [/^America\/Toronto|^America\/Vancouver|^America\/Montreal|^America\/Edmonton|^America\/Winnipeg|^America\/Halifax/i, 'CA'],
  [/^America\/Mexico_City|^America\/Cancun|^America\/Monterrey|^America\/Tijuana/i, 'MX'],
  [/^America\/Sao_Paulo|^America\/Fortaleza|^America\/Manaus|^America\/Recife/i, 'BR'],
  [/^America\/Argentina/i, 'AR'],
  [/^America\/Bogota/i, 'CO'],
  [/^America\/Santiago/i, 'CL'],
  [/^America\/Lima/i, 'PE'],
  [/^America\/New_York|^America\/Chicago|^America\/Denver|^America\/Los_Angeles|^America\/Phoenix|^America\/Anchorage|^Pacific\/Honolulu/i, 'US'],
  [/^Australia\//i, 'AU'],
  [/^Pacific\/Auckland/i, 'NZ'],
  [/^Asia\/Tokyo/i, 'JP'],
  [/^Asia\/Seoul/i, 'KR'],
  [/^Asia\/Shanghai|^Asia\/Chongqing|^Asia\/Urumqi/i, 'CN'],
  [/^Asia\/Taipei/i, 'TW'],
  [/^Asia\/Hong_Kong/i, 'HK'],
  [/^Asia\/Singapore/i, 'SG'],
  [/^Asia\/Kolkata|^Asia\/Calcutta/i, 'IN'],
  [/^Asia\/Dhaka/i, 'BD'],
  [/^Asia\/Karachi/i, 'PK'],
  [/^Asia\/Bangkok/i, 'TH'],
  [/^Asia\/Ho_Chi_Minh|^Asia\/Saigon/i, 'VN'],
  [/^Asia\/Jakarta|^Asia\/Makassar|^Asia\/Jayapura/i, 'ID'],
  [/^Asia\/Kuala_Lumpur/i, 'MY'],
  [/^Asia\/Manila/i, 'PH'],
  [/^Asia\/Riyadh/i, 'SA'],
  [/^Asia\/Dubai/i, 'AE'],
  [/^Asia\/Jerusalem/i, 'IL'],
  [/^Africa\/Cairo/i, 'EG'],
  [/^Africa\/Johannesburg/i, 'ZA'],
  [/^Africa\/Lagos/i, 'NG'],
  [/^Africa\/Nairobi/i, 'KE'],
];

export function resolveLocaleProfileFromCountry(
  countryCode?: string | null,
  timezone?: string | null
): CountryLocaleProfile {
  const code = (countryCode || '').trim().toUpperCase();
  if (code && GLOBAL_COUNTRY_LOCALES[code]) {
    return GLOBAL_COUNTRY_LOCALES[code];
  }

  // Handle valid 2-letter ISO code not explicitly in raw map cleanly using standard intl region locale
  if (code && /^[A-Z]{2}$/.test(code)) {
    const primaryLocale = `en-${code}`;
    const acceptLanguageHeader = `${primaryLocale},en;q=0.9`;
    return {
      countryCode: code,
      primaryLocale,
      acceptLanguageHeader,
      navigatorLanguages: [primaryLocale, 'en'],
      windowsVoices: makeVoicesForLocale(primaryLocale),
    };
  }

  if (timezone) {
    for (const [pattern, inferredCode] of TIMEZONE_TO_COUNTRY_FALLBACK) {
      if (pattern.test(timezone) && GLOBAL_COUNTRY_LOCALES[inferredCode]) {
        return GLOBAL_COUNTRY_LOCALES[inferredCode];
      }
    }
  }

  return GLOBAL_COUNTRY_LOCALES.US;
}
