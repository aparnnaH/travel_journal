// Collectible country stamp catalog.
// Curated entries define finished stamp art, while atlas placeholder entries
// ensure every map country can still produce a passport slot before custom art
// exists.
import type {
  CountryStamp,
  StampAssetFormat,
  StampColor,
  StampRarity,
  StampShape,
  StampVisualConfig,
} from '@/types/stamps';
import {
  createCountryArtworkAsset,
  createPlaceholderArtworkAsset,
  createStampAsset,
  createStampLayer,
  createTextureAsset,
  STAMP_PUBLIC_ROOT,
  normalizeCountryToStampId,
} from '@/lib/stamps/assets';
import { ATLAS_STAMP_COUNTRIES } from './atlasCountries';
import type { AtlasStampCountry } from './atlasCountries';

// Shared texture assets are layered onto every stamp so curated and placeholder
// artwork have the same archival passport feel.
const paperFiber = createTextureAsset('paper-fiber', 'paper-fiber.svg', 'Subtle archival paper fiber');
const inkBleed = createTextureAsset('ink-bleed', 'ink-bleed.svg', 'Soft uneven ink bleed texture');
const wornEdge = createTextureAsset('worn-edge', 'worn-edge.svg', 'Worn passport stamp edge texture');
const cancellationRings = createTextureAsset(
  'cancellation-rings',
  'cancellation-rings.svg',
  'Layered passport cancellation rings',
);

// Base layers are reused by all stamps to avoid repeating texture metadata in
// every country entry.
const baseTextureLayers = [
  createStampLayer({
    id: 'paper-fiber-layer',
    asset: paperFiber,
    opacity: 0.38,
    blend_mode: 'multiply',
    scale: 1.04,
  }),
  createStampLayer({
    id: 'ink-bleed-layer',
    asset: inkBleed,
    opacity: 0.28,
    blend_mode: 'color-burn',
    rotation: -4,
    scale: 1.08,
  }),
];

// Overlay layers sit above the central artwork and add worn-edge/cancellation
// effects during rendering.
const baseOverlayLayers = [
  createStampLayer({
    id: 'worn-edge-layer',
    asset: wornEdge,
    opacity: 0.46,
    blend_mode: 'multiply',
    scale: 1.02,
  }),
  createStampLayer({
    id: 'cancellation-ring-layer',
    asset: cancellationRings,
    opacity: 0.2,
    blend_mode: 'multiply',
    rotation: 8,
    scale: 0.98,
    locked_visible: false,
  }),
];

interface StampInput {
  id: string;
  country_name: string;
  region: string;
  emoji: string;
  shape: StampShape;
  colors: StampColor;
  rarity: StampRarity;
  cultural_elements: string[];
  border_style: CountryStamp['border_style'];
  rotation_angle: number;
  artwork_format?: StampAssetFormat;
  visual: StampVisualConfig;
  prompt_hint: string;
  atlas_ids?: string[];
  aliases?: string[];
}

// Name lookup connects curated country names to the atlas metadata used by the
// map/passport matching layer.
const atlasCountryByName = new Map(
  ATLAS_STAMP_COUNTRIES.map((country) => [normalizeCountryToStampId(country.name), country]),
);

// Pulls atlas ids and aliases for a country when a curated stamp does not define
// them manually.
const getAtlasStampMetadata = (countryName: string) => {
  const atlasCountry = atlasCountryByName.get(normalizeCountryToStampId(countryName));

  return {
    atlas_ids: atlasCountry ? [atlasCountry.atlas_id] : undefined,
    aliases: atlasCountry?.aliases,
  };
};

// Factory for curated country stamps. It attaches artwork, shared textures,
// atlas metadata, and alias de-duplication in one place.
const createCountryStamp = ({
  prompt_hint,
  artwork_format = 'webp',
  ...stamp
}: StampInput): CountryStamp => {
  const atlasMetadata = getAtlasStampMetadata(stamp.country_name);
  const aliases = Array.from(new Set([...(atlasMetadata.aliases ?? []), ...(stamp.aliases ?? [])]));

  return {
    ...stamp,
    asset: createCountryArtworkAsset(stamp.id, stamp.country_name, prompt_hint, artwork_format),
    texture_layers: baseTextureLayers,
    overlay_layers: baseOverlayLayers,
    atlas_ids: stamp.atlas_ids ?? atlasMetadata.atlas_ids,
    aliases: aliases.length > 0 ? aliases : undefined,
  };
};

// Placeholder palettes rotate through neutral stamp colors so countries without
// custom artwork still look intentionally designed in the passport.
const placeholderPalettes: StampColor[] = [
  { primary: '#4d4a45', secondary: '#9b7a3f', background: '#f1e6d2', border: '#3b3128' },
  { primary: '#1f6677', secondary: '#b68d32', background: '#eef1e9', border: '#253842' },
  { primary: '#7d3654', secondary: '#9b7a3f', background: '#f3e5db', border: '#3c2830' },
  { primary: '#2f604d', secondary: '#b68d32', background: '#edf0df', border: '#263a32' },
  { primary: '#8f3a21', secondary: '#1f6677', background: '#f5e6ce', border: '#3d2b1f' },
];

// Some placeholder countries already have imported raster artwork. This map
// keeps those filenames separate from the normalized stamp ids.
const importedPlaceholderArtworkFiles: Record<string, string> = {
  afghanistan: 'Afghanistan.webp',
  albania: 'Albania.webp',
  algeria: 'Algeria.webp',
  angola: 'angola.webp',
  antarctica: 'Antarctica.webp',
  argentina: 'Argentina.webp',
  armenia: 'Armenia.webp',
  australia: 'australia.webp',
  austria: 'austria.webp',
  azerbaijan: 'azerbaijan.webp',
  bahamas: 'bahamas.webp',
  bangladesh: 'bangladesh.webp',
  belarus: 'belarus.webp',
  belgium: 'belgium.webp',
  belize: 'belize.webp',
  benin: 'benin.webp',
  bhutan: 'bhutan.webp',
  bolivia: 'bolivia.webp',
  'bosnia-and-herz': 'bosnia_herzegovina.webp',
  botswana: 'botswana.webp',
  brunei: 'brunei.webp',
  bulgaria: 'bulgaria.webp',
  'burkina-faso': 'burkina_faso.webp',
  burundi: 'burundi.webp',
  cambodia: 'cambodia.webp',
  cameroon: 'cameroon.webp',
  'central-african-rep': 'central_african_republic_.webp',
  chad: 'chad.webp',
  chile: 'chile.webp',
  china: 'china.webp',
  colombia: 'colombia.webp',
  congo: 'congo.webp',
  'costa-rica': 'costa_rica.webp',
  'cote-divoire': 'cote_divoire.webp',
  croatia: 'croatia.webp',
  cuba: 'cuba.webp',
  cyprus: 'cyprus.webp',
  czechia: 'czechia.webp',
  'dem-rep-congo': 'dem-rep-congo.webp',
  denmark: 'denmark.webp',
  djibouti: 'djibouti.webp',
  'dominican-rep': 'dominican-rep.webp',
  ecuador: 'ecuador.webp',
  'el-salvador': 'el-salvador.webp',
  'eq-guinea': 'eq-guinea.webp',
  eritrea: 'eritrea.webp',
  estonia: 'estonia.webp',
  eswatini: 'eswatini.webp',
  ethiopia: 'ethiopia.webp',
  'falkland-is': 'falkland-is.webp',
  fiji: 'fiji.webp',
  finland: 'finland.webp',
  'fr-s-antarctic-lands': 'fr-s-antarctic-lands.webp',
  gabon: 'gabon.webp',
  gambia: 'gambia.webp',
  georgia: 'georgia.webp',
  germany: 'germany.webp',
  ghana: 'ghana.webp',
  greenland: 'greenland.webp',
  guatemala: 'guatemala.webp',
  guinea: 'guinea.webp',
  'guinea-bissau': 'guinea-bissau.webp',
  guyana: 'guyana.webp',
  haiti: 'haiti.webp',
  honduras: 'honduras.webp',
  hungary: 'hungary.webp',
  india: 'india.webp',
  indonesia: 'indonesia.webp',
  iran: 'iran.webp',
  iraq: 'iraq.webp',
  ireland: 'ireland.webp',
  israel: 'israel.webp',
  jamaica: 'jamaica.webp',
  jordan: 'jordan.webp',
  kazakhstan: 'kazakhstan.webp',
  kenya: 'kenya.webp',
  kosovo: 'kosovo.webp',
  kuwait: 'Kuwait.webp',
  kyrgyzstan: 'kyrgyzstan.webp',
  laos: 'laos.webp',
  latvia: 'latvia.webp',
  lebanon: 'lebanon.webp',
  lesotho: 'lesotho.webp',
  liberia: 'liberia.webp',
  libya: 'libya.webp',
  lithuania: 'lithuanian.webp',
  luxembourg: 'luxembourg.webp',
  macedonia: 'macedonia.webp',
  madagascar: 'madagascar.webp',
  malawi: 'malawi.webp',
  malaysia: 'malaysia.webp',
  mali: 'mali.webp',
  mauritania: 'mauritania.webp',
  moldova: 'moldova.webp',
  mongolia: 'mongolian.webp',
  montenegro: 'montenegro.webp',
  morocco: 'morocco.webp',
  mozambique: 'mozambique.webp',
  myanmar: 'myanmar.webp',
  'n-cyprus': 'n-cyprus.webp',
  namibia: 'namibia.webp',
  nepal: 'nepal.webp',
  netherlands: 'netherlands.webp',
  'new-caledonia': 'new-caledonia.webp',
  'new-zealand': 'new-zealand.webp',
  nicaragua: 'nicaragua.webp',
  nigeria: 'nigeria.webp',
  niger: 'niger.webp',
  'north-korea': 'north-korea.webp',
  norway: 'norway.webp',
  oman: 'oman.webp',
  pakistan: 'pakistan.webp',
  palestine: 'palestine.webp',
  panama: 'panama.webp',
  'papua-new-guinea': 'papua-new-guinea.webp',
  paraguay: 'paraguay.webp',
  peru: 'peru.webp',
  philippines: 'philippines.webp',
  poland: 'poland.webp',
  portugal: 'portugal.webp',
  'puerto-rico': 'puerto-rico.webp',
  qatar: 'qatar.webp',
  romania: 'Romania.webp',
  russia: 'russia.webp',
  rwanda: 'rwanda.webp',
  's-sudan': 's-sudan.webp',
  'saudi-arabia': 'saudi-arabia.webp',
  senegal: 'senegal.webp',
  serbia: 'serbia.webp',
  'sierra-leone': 'sierra_leone.webp',
  slovakia: 'slovakia.webp',
  slovenia: 'slovenia.webp',
  'solomon-is': 'solomon-is.webp',
  somalia: 'somalia.webp',
  somaliland: 'somaliland.webp',
  'south-africa': 'south-africa.webp',
  'south-korea': 'south-korea.webp',
  spain: 'spain.webp',
  'sri-lanka': 'sri-lanka.webp',
  sudan: 'sudan.webp',
  suriname: 'suriname.webp',
  sweden: 'sweden.webp',
  switzerland: 'switzerland.webp',
  syria: 'syria.webp',
  taiwan: 'taiwan.webp',
  tajikistan: 'tajikistan.webp',
  tanzania: 'tanzania.webp',
  'timor-leste': 'timor-leste.webp',
  togo: 'togo.webp',
  'trinidad-and-tobago': 'trinidad-and-tobago.webp',
  tunisia: 'tunisia.webp',
  turkey: 'turkey.webp',
  turkmenistan: 'turkmenistan.webp',
  uganda: 'uganda.webp',
  ukraine: 'ukraine.webp',
  'united-arab-emirates': 'united-arab-emirates.webp',
  'united-kingdom': 'united-kingdom.webp',
  'united-states-of-america': 'united-states-of-america.webp',
  uruguay: 'uruguay.webp',
  uzbekistan: 'uzbekistan.webp',
  vanuatu: 'vanuatu.webp',
  venezuela: 'venezuela.webp',
  vietnam: 'vietnam.webp',
  'w-sahara': 'w-sahara.webp',
  yemen: 'yemen.webp',
  zambia: 'zambia.webp',
  zimbabwe: 'zimbabwe.webp',
};

// Wraps imported placeholder art in the same asset shape used by curated art.
const createImportedPlaceholderArtworkAsset = (
  stampId: string,
  countryName: string,
  fileName: string,
) =>
  createStampAsset({
    id: `${stampId}-imported-artwork`,
    src: `${STAMP_PUBLIC_ROOT}/countries/${fileName}`,
    format: 'webp',
    role: 'artwork',
    alt: `${countryName} imported collectible passport stamp artwork`,
    width: 1024,
    height: 1024,
    prompt_hint: `Imported transparent country stamp centerpiece artwork for ${countryName}.`,
  });

// Region groupings are keyed by atlas id because placeholder stamps are created
// directly from the atlas country catalog.
const atlasRegionGroups: Record<string, string[]> = {
  Africa: [
    '834',
    '732',
    '180',
    '706',
    '404',
    '729',
    '148',
    '710',
    '426',
    '716',
    '072',
    '516',
    '686',
    '466',
    '478',
    '204',
    '562',
    '566',
    '120',
    '768',
    '288',
    '384',
    '324',
    '624',
    '430',
    '694',
    '854',
    '140',
    '178',
    '266',
    '226',
    '894',
    '454',
    '508',
    '748',
    '024',
    '108',
    '450',
    '270',
    '788',
    '012',
    '232',
    '504',
    '818',
    '434',
    '231',
    '262',
    'SOMALILAND',
    '800',
    '646',
    '728',
  ],
  Asia: [
    '398',
    '860',
    '360',
    '626',
    '376',
    '422',
    '275',
    '400',
    '784',
    '634',
    '414',
    '368',
    '512',
    '116',
    '764',
    '418',
    '104',
    '704',
    '408',
    '410',
    '496',
    '356',
    '050',
    '064',
    '524',
    '586',
    '004',
    '762',
    '417',
    '795',
    '364',
    '760',
    '051',
    '792',
    '144',
    '156',
    '158',
    '031',
    '268',
    '608',
    '458',
    '096',
    '392',
    '887',
    '682',
    'N. CYPRUS',
    '196',
  ],
  Europe: [
    '643',
    '578',
    '250',
    '752',
    '112',
    '804',
    '616',
    '040',
    '348',
    '498',
    '642',
    '440',
    '428',
    '233',
    '276',
    '100',
    '300',
    '008',
    '191',
    '756',
    '442',
    '056',
    '528',
    '620',
    '724',
    '372',
    '380',
    '208',
    '826',
    '352',
    '705',
    '246',
    '703',
    '203',
    '070',
    '807',
    '688',
    '499',
    'KOSOVO',
  ],
  'North America': [
    '124',
    '840',
    '332',
    '214',
    '044',
    '304',
    '484',
    '591',
    '188',
    '558',
    '340',
    '222',
    '320',
    '084',
    '630',
    '388',
    '192',
    '780',
  ],
  'South America': [
    '032',
    '152',
    '238',
    '858',
    '076',
    '068',
    '604',
    '170',
    '862',
    '328',
    '740',
    '218',
    '600',
  ],
  Oceania: ['242', '598', '548', '540', '090', '554', '036'],
  Antarctica: ['260', '010'],
};

// Fast lookup for assigning a placeholder stamp to a broad passport region.
const atlasRegionById = new Map(
  Object.entries(atlasRegionGroups).flatMap(([region, atlasIds]) =>
    atlasIds.map((atlasId) => [atlasId, region] as const),
  ),
);

// Defaults to a global bucket if a country id is not in the curated region map.
const getAtlasCountryRegion = (atlasId: string) => atlasRegionById.get(atlasId) ?? 'Global Archive';

// Produces a short cancellation code from a country name for placeholder stamps.
const getPlaceholderCode = (countryName: string) => {
  const initials = countryName
    .replace(/[^a-zA-Z\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();

  return initials.padEnd(3, 'X');
};

// Builds a usable stamp for every atlas country that does not have custom
// metadata. This keeps the passport complete while marking unfinished artwork.
const createAtlasPlaceholderStamp = (country: AtlasStampCountry, index: number): CountryStamp => {
  const id = normalizeCountryToStampId(country.name);
  const colors = placeholderPalettes[index % placeholderPalettes.length];
  const code = getPlaceholderCode(country.name);
  const importedArtworkFile = importedPlaceholderArtworkFiles[id];
  const hasImportedArtwork = Boolean(importedArtworkFile);

  return {
    id,
    country_name: country.name,
    region: getAtlasCountryRegion(country.atlas_id),
    emoji: '',
    shape: 'rounded-square',
    colors,
    rarity: 'common',
    cultural_elements: hasImportedArtwork
      ? ['country seal', 'imported artwork', 'passport archive']
      : ['country seal', 'artwork pending', 'passport archive'],
    border_style: 'simple',
    rotation_angle: ((index % 9) - 4) * 0.28,
    asset: importedArtworkFile
      ? createImportedPlaceholderArtworkAsset(id, country.name, importedArtworkFile)
      : createPlaceholderArtworkAsset(id, country.name),
    texture_layers: baseTextureLayers,
    overlay_layers: baseOverlayLayers,
    visual: {
      edition_name: hasImportedArtwork ? 'Imported Country Seal' : 'Artwork Pending',
      serial: `GL-${String(index + 1).padStart(4, '0')}`,
      issued_by: 'Global Registry',
      paper_tone: colors.background,
      finish: 'archival-paper',
      ink_level: hasImportedArtwork ? 'balanced' : 'faded',
      ink_bleed: 0.42,
      wear: 0.36,
      emboss: 0.38,
      rotation_jitter: 0.22,
      cancellation: {
        label: 'Archive',
        code,
        date_label: hasImportedArtwork ? 'Filed' : 'Pending',
        rotation: ((index % 7) - 3) * 3,
        opacity: 0.28,
      },
    },
    atlas_ids: [country.atlas_id],
    aliases: country.aliases,
    is_placeholder: !hasImportedArtwork,
  };
};

// Hand-authored stamps with country-specific visual identity and prompt hints.
const CURATED_COUNTRY_STAMPS: CountryStamp[] = [
  createCountryStamp({
    id: 'japan',
    country_name: 'Japan',
    region: 'Asia',
    emoji: '🇯🇵',
    shape: 'rounded-square',
    colors: {
      primary: '#9e1b32',
      secondary: '#d9a441',
      background: '#fff4e8',
      border: '#35261d',
    },
    rarity: 'rare',
    cultural_elements: ['torii gate', 'sakura blossoms', 'Mount Fuji'],
    border_style: 'decorative',
    rotation_angle: -2.4,
    prompt_hint:
      'Transparent SVG or PNG, vintage Japanese passport stamp, torii gate, Mount Fuji, sakura, imperfect red ink, worn edges.',
    visual: {
      edition_name: 'Sakura Transit Seal',
      serial: 'JP-1847',
      issued_by: 'Tokyo Field Office',
      paper_tone: '#fff1df',
      finish: 'debossed-ink',
      ink_level: 'saturated',
      ink_bleed: 0.72,
      wear: 0.38,
      emboss: 0.58,
      rotation_jitter: 0.8,
      cancellation: {
        label: 'Tokyo',
        code: 'HND',
        date_label: 'Arrived',
        rotation: -11,
        opacity: 0.45,
      },
    },
  }),
  createCountryStamp({
    id: 'france',
    country_name: 'France',
    region: 'Europe',
    emoji: '🇫🇷',
    shape: 'rounded-square',
    colors: {
      primary: '#1f4f8f',
      secondary: '#a67c2d',
      background: '#f6edda',
      border: '#273345',
    },
    rarity: 'epic',
    cultural_elements: ['Eiffel Tower', 'fleur-de-lis', 'Art Nouveau'],
    border_style: 'ornate',
    rotation_angle: 1.1,
    prompt_hint:
      'Transparent SVG or PNG, French vintage passport stamp, Eiffel silhouette, fleur-de-lis, Art Nouveau linework, blue ink, aged paper impression.',
    visual: {
      edition_name: 'Left Bank Entry Mark',
      serial: 'FR-2201',
      issued_by: 'Paris Bureau',
      paper_tone: '#f5ead1',
      finish: 'foil-accent',
      ink_level: 'balanced',
      ink_bleed: 0.58,
      wear: 0.31,
      emboss: 0.66,
      rotation_jitter: 0.4,
      cancellation: {
        label: 'Paris',
        code: 'CDG',
        date_label: 'Entree',
        rotation: 9,
        opacity: 0.38,
      },
    },
  }),
  createCountryStamp({
    id: 'canada',
    country_name: 'Canada',
    region: 'North America',
    emoji: '🇨🇦',
    shape: 'rounded-square',
    colors: {
      primary: '#b3212d',
      secondary: '#2f604d',
      background: '#f4f1e9',
      border: '#4d2d2e',
    },
    rarity: 'common',
    cultural_elements: ['maple leaf', 'pine trees', 'snow fields'],
    border_style: 'simple',
    rotation_angle: -0.7,
    prompt_hint:
      'Transparent SVG or PNG, Canadian collectible passport stamp, maple leaf, pine forest, winter postal mark, red ink, tactile worn border.',
    visual: {
      edition_name: 'Maple Customs Cachet',
      serial: 'CA-0904',
      issued_by: 'Northern Desk',
      paper_tone: '#f7efe3',
      finish: 'matte-ink',
      ink_level: 'balanced',
      ink_bleed: 0.49,
      wear: 0.42,
      emboss: 0.4,
      rotation_jitter: 0.6,
      cancellation: {
        label: 'Vancouver',
        code: 'YVR',
        date_label: 'Cleared',
        rotation: -7,
        opacity: 0.35,
      },
    },
  }),
  createCountryStamp({
    id: 'egypt',
    country_name: 'Egypt',
    region: 'Africa',
    emoji: '🇪🇬',
    shape: 'rounded-square',
    colors: {
      primary: '#8f3a21',
      secondary: '#c59b42',
      background: '#fbefd6',
      border: '#3a2a1c',
    },
    rarity: 'epic',
    cultural_elements: ['hieroglyphs', 'pyramids', 'scarab'],
    border_style: 'decorative',
    rotation_angle: 2.1,
    prompt_hint:
      'Transparent SVG or PNG, Egyptian passport stamp collectible, pyramids, scarab, tiny hieroglyphic border, sienna ink, antique archive texture.',
    visual: {
      edition_name: 'Nile Archive Seal',
      serial: 'EG-3019',
      issued_by: 'Cairo Registry',
      paper_tone: '#f8e7c5',
      finish: 'debossed-ink',
      ink_level: 'saturated',
      ink_bleed: 0.68,
      wear: 0.5,
      emboss: 0.62,
      rotation_jitter: 0.9,
      cancellation: {
        label: 'Cairo',
        code: 'CAI',
        date_label: 'Recorded',
        rotation: 13,
        opacity: 0.42,
      },
    },
  }),
  createCountryStamp({
    id: 'brazil',
    country_name: 'Brazil',
    region: 'South America',
    emoji: '🇧🇷',
    shape: 'rounded-square',
    colors: {
      primary: '#18724a',
      secondary: '#d5a82f',
      background: '#f8eedf',
      border: '#274b63',
    },
    rarity: 'uncommon',
    cultural_elements: ['carnival rhythm', 'tropical leaves', 'rainforest'],
    border_style: 'decorative',
    rotation_angle: -1.6,
    prompt_hint:
      'Transparent SVG or PNG, Brazilian travel stamp, tropical leafwork, carnival geometry, rainforest badge, green and gold ink, imperfect print.',
    visual: {
      edition_name: 'Rainforest Entry Badge',
      serial: 'BR-5520',
      issued_by: 'Rio Desk',
      paper_tone: '#f7ead9',
      finish: 'matte-ink',
      ink_level: 'balanced',
      ink_bleed: 0.55,
      wear: 0.34,
      emboss: 0.46,
      rotation_jitter: 0.7,
      cancellation: {
        label: 'Rio',
        code: 'GIG',
        date_label: 'Entrada',
        rotation: -9,
        opacity: 0.37,
      },
    },
  }),
  createCountryStamp({
    id: 'italy',
    country_name: 'Italy',
    region: 'Europe',
    emoji: '🇮🇹',
    shape: 'rounded-square',
    colors: {
      primary: '#2b6f4a',
      secondary: '#a83a32',
      background: '#faf0dc',
      border: '#302a20',
    },
    rarity: 'rare',
    cultural_elements: ['Roman columns', 'Renaissance seal', 'terracotta'],
    border_style: 'ornate',
    rotation_angle: 0.5,
    prompt_hint:
      'Transparent SVG or PNG, Italian vintage passport stamp, Roman column, Renaissance medallion, olive branch, green ink, terracotta accent.',
    visual: {
      edition_name: 'Grand Tour Medallion',
      serial: 'IT-1186',
      issued_by: 'Roma Archivio',
      paper_tone: '#f8e9cf',
      finish: 'archival-paper',
      ink_level: 'balanced',
      ink_bleed: 0.52,
      wear: 0.28,
      emboss: 0.52,
      rotation_jitter: 0.35,
      cancellation: {
        label: 'Roma',
        code: 'FCO',
        date_label: 'Visto',
        rotation: 7,
        opacity: 0.39,
      },
    },
  }),
  createCountryStamp({
    id: 'greece',
    country_name: 'Greece',
    region: 'Europe',
    emoji: '🇬🇷',
    shape: 'rounded-square',
    colors: {
      primary: '#245d8f',
      secondary: '#b48a3c',
      background: '#eef5f4',
      border: '#24364a',
    },
    rarity: 'rare',
    cultural_elements: ['Greek columns', 'meander pattern', 'olive branches'],
    border_style: 'decorative',
    rotation_angle: 1.8,
    prompt_hint:
      'Transparent SVG or PNG, Greek collectible passport stamp, column silhouette, meander border, olive branch, Aegean blue ink, distressed print.',
    visual: {
      edition_name: 'Aegean Port Seal',
      serial: 'GR-4072',
      issued_by: 'Athens Port Office',
      paper_tone: '#edf4ef',
      finish: 'debossed-ink',
      ink_level: 'balanced',
      ink_bleed: 0.5,
      wear: 0.33,
      emboss: 0.57,
      rotation_jitter: 0.5,
      cancellation: {
        label: 'Athens',
        code: 'ATH',
        date_label: 'Entry',
        rotation: -8,
        opacity: 0.4,
      },
    },
  }),
  createCountryStamp({
    id: 'mexico',
    country_name: 'Mexico',
    region: 'North America',
    emoji: '🇲🇽',
    shape: 'rounded-square',
    colors: {
      primary: '#a43d2d',
      secondary: '#2f7255',
      background: '#fff0d8',
      border: '#49322a',
    },
    rarity: 'uncommon',
    cultural_elements: ['Aztec geometry', 'marigolds', 'agave'],
    border_style: 'decorative',
    rotation_angle: -2.2,
    prompt_hint:
      'Transparent SVG or PNG, Mexico passport stamp, Aztec geometry, marigold petals, agave, warm red ink, scrapbook ephemera feel.',
    visual: {
      edition_name: 'Marigold Border Mark',
      serial: 'MX-7611',
      issued_by: 'Mexico City Desk',
      paper_tone: '#fde9c6',
      finish: 'matte-ink',
      ink_level: 'saturated',
      ink_bleed: 0.62,
      wear: 0.45,
      emboss: 0.44,
      rotation_jitter: 0.8,
      cancellation: {
        label: 'Mexico City',
        code: 'MEX',
        date_label: 'Entrada',
        rotation: 11,
        opacity: 0.41,
      },
    },
  }),
  createCountryStamp({
    id: 'thailand',
    country_name: 'Thailand',
    region: 'Asia',
    emoji: '🇹🇭',
    shape: 'rounded-square',
    colors: {
      primary: '#8f2f43',
      secondary: '#c6a34a',
      background: '#fff3df',
      border: '#26364d',
    },
    rarity: 'rare',
    cultural_elements: ['temple roof', 'lotus', 'gold leaf'],
    border_style: 'ornate',
    rotation_angle: 1.3,
    prompt_hint:
      'Transparent SVG or PNG, Thai passport stamp collectible, temple roofline, lotus, gold leaf details, deep rose ink, worn handmade stamp edges.',
    visual: {
      edition_name: 'Lotus Visa Cachet',
      serial: 'TH-6408',
      issued_by: 'Bangkok Registry',
      paper_tone: '#fcebd1',
      finish: 'foil-accent',
      ink_level: 'balanced',
      ink_bleed: 0.57,
      wear: 0.32,
      emboss: 0.64,
      rotation_jitter: 0.6,
      cancellation: {
        label: 'Bangkok',
        code: 'BKK',
        date_label: 'Admitted',
        rotation: -10,
        opacity: 0.39,
      },
    },
  }),
  createCountryStamp({
    id: 'iceland',
    country_name: 'Iceland',
    region: 'Europe',
    emoji: '🇮🇸',
    shape: 'rounded-square',
    colors: {
      primary: '#1f6677',
      secondary: '#7a3f82',
      background: '#eef6f3',
      border: '#26333b',
    },
    rarity: 'legendary',
    cultural_elements: ['aurora', 'glaciers', 'volcanic ridge'],
    border_style: 'simple',
    rotation_angle: -0.4,
    prompt_hint:
      'Transparent SVG or PNG, Iceland legendary passport stamp, aurora bands, glacier peaks, volcanic ridge, teal ink, premium worn collectible.',
    visual: {
      edition_name: 'Aurora Expedition Mark',
      serial: 'IS-9910',
      issued_by: 'Reykjavik Office',
      paper_tone: '#edf4ef',
      finish: 'archival-paper',
      ink_level: 'faded',
      ink_bleed: 0.46,
      wear: 0.37,
      emboss: 0.5,
      rotation_jitter: 0.35,
      cancellation: {
        label: 'Reykjavik',
        code: 'KEF',
        date_label: 'Landed',
        rotation: 8,
        opacity: 0.34,
      },
    },
  }),
];

const curatedCountryKeys = new Set(
  CURATED_COUNTRY_STAMPS.flatMap((stamp) => [
    stamp.id,
    normalizeCountryToStampId(stamp.country_name),
    ...(stamp.aliases ?? []).map((alias) => normalizeCountryToStampId(alias)),
  ]),
);

const PLACEHOLDER_COUNTRY_STAMPS = ATLAS_STAMP_COUNTRIES.filter(
  (country) => !curatedCountryKeys.has(normalizeCountryToStampId(country.name)),
).map(createAtlasPlaceholderStamp);

export const COUNTRY_STAMPS: CountryStamp[] = [
  ...CURATED_COUNTRY_STAMPS,
  ...PLACEHOLDER_COUNTRY_STAMPS,
];

export const STAMP_REGIONS = [
  'Africa',
  'Asia',
  'Europe',
  'North America',
  'South America',
  'Oceania',
  'Antarctica',
  'Global Archive',
];

export const RARITY_COLORS: Record<StampRarity, string> = {
  common: '#6f675c',
  uncommon: '#18724a',
  rare: '#245d8f',
  epic: '#7d3654',
  legendary: '#b68d32',
};
