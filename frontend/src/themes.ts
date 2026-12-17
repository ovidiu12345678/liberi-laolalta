// Temele platformei. Fiecare temă dă 6 culori de bază; restul paletei (linii, nuanțe, culori de text)
// se calculează în derive(), cu verificare de contrast, ca textul să rămână lizibil în orice temă.

export type ThemeGroup = 'light' | 'dark' | 'season' | 'holiday' | 'christmas' | 'easter' | 'newyear';
export type Pattern = 'snow' | 'stars' | 'ornaments' | 'trees' | 'holly' | 'eggs' | 'eggs-folk' | 'flowers' | 'willow' | 'fireworks' | 'confetti' | 'bubbles' | 'streamers';
export type Theme = {
  id: string; name: string; group: ThemeGroup; mode: 'light' | 'dark';
  bg: string; surface: string; ink: string; primary: string; accent: string; secondary: string;
  emoji?: string; pattern?: Pattern; family?: string;
};

export const groups: {id: ThemeGroup; label: string}[] = [
  {id: 'light', label: 'Luminoase'},
  {id: 'dark', label: 'Întunecate'},
  {id: 'season', label: 'Anotimpuri'},
  {id: 'holiday', label: 'Sărbători'},
  {id: 'christmas', label: 'Crăciun'},
  {id: 'easter', label: 'Paște'},
  {id: 'newyear', label: 'Revelion'},
];

type Row = [id: string, name: string, bg: string, surface: string, ink: string, primary: string, accent: string, secondary: string, emoji?: string];

const light: Row[] = [
  ['padure', 'Pădure', '#f5efe3', '#fffcf6', '#1d2b25', '#173e35', '#a8322a', '#b98228'],
  ['cer', 'Cer', '#eef3f7', '#fbfdff', '#1a2733', '#1f4e6e', '#c2513a', '#3f8fbf'],
  ['apus', 'Apus', '#f8efe9', '#fffaf7', '#2b1d19', '#7a3b2e', '#c9692c', '#d9a441'],
  ['violet-light', 'Violet deschis', '#f4f0fa', '#fdfbff', '#241d33', '#5b3c9e', '#b0417a', '#8a6fd1'],
  ['lavanda', 'Lavandă', '#f3f1f8', '#fcfbfe', '#26233a', '#6a55a8', '#a34e86', '#9a8bd4'],
  ['liliac', 'Liliac', '#f7f0f6', '#fffafd', '#2e1f2c', '#7d3f78', '#c25a7c', '#b088c0'],
  ['trandafir', 'Trandafir', '#fbf0f1', '#fffafa', '#2f1c20', '#9c2f4a', '#d0604c', '#e0a3ad'],
  ['piersica', 'Piersică', '#fcf1ea', '#fffaf6', '#33211a', '#a2482c', '#d9784a', '#e8b07c'],
  ['nisip', 'Nisip', '#f6f0e4', '#fffcf5', '#2c261c', '#6b5a2e', '#b5562f', '#c9a35a'],
  ['miere', 'Miere', '#faf3e1', '#fffcf3', '#2d2414', '#8a5a12', '#b8431f', '#d8a531'],
  ['lamaie', 'Lămâie', '#f8f7e6', '#fffff6', '#26261a', '#5d6410', '#b0482a', '#c9b52a'],
  ['menta', 'Mentă', '#edf6f1', '#fafffc', '#17291f', '#1f6b4a', '#c0533f', '#4fae86'],
  ['salvie', 'Salvie', '#f0f3ec', '#fbfdf8', '#20281d', '#4d6b3c', '#a65a3a', '#93a97a'],
  ['ocean', 'Ocean', '#ecf4f6', '#f9fdfe', '#13262c', '#0f5c6e', '#d0603a', '#3fa3b8'],
  ['turcoaz', 'Turcoaz', '#eaf6f5', '#f8fffe', '#12292a', '#0c6b68', '#c84f6a', '#44b3ad'],
  ['azur', 'Azur', '#edf2fb', '#fafcff', '#18213a', '#2747a0', '#d1553a', '#6d8ee0'],
  ['indigo-light', 'Indigo deschis', '#eff0f9', '#fbfbff', '#1d1f3a', '#3b3f9e', '#c24d6c', '#7c80d6'],
  ['grafit-light', 'Grafit deschis', '#f1f2f3', '#ffffff', '#1e2226', '#3a4550', '#b8473a', '#7d8a96'],
  ['hartie', 'Hârtie', '#f7f6f2', '#ffffff', '#222222', '#333333', '#b5382c', '#8c7a5b'],
  ['portelan', 'Porțelan', '#f2f5f8', '#ffffff', '#1c2430', '#1f3d63', '#b2453b', '#8aa1bd'],
  ['cafea-lapte', 'Cafea cu lapte', '#f4ede5', '#fffaf4', '#2b2119', '#5e3f2a', '#b04a2e', '#b08968'],
  ['cireasa', 'Cireașă', '#fbeff0', '#fffafa', '#2c1518', '#8e1b2e', '#d1603d', '#e39aa4'],
  ['coral', 'Coral', '#fdf0ec', '#fffaf8', '#30201b', '#b0452f', '#2d7a8c', '#f0a07f'],
  ['fistic', 'Fistic', '#f1f5e9', '#fcfff7', '#1f2817', '#4f7a26', '#b04d3a', '#a9c46a'],
  ['bujor', 'Bujor', '#fbeef4', '#fff9fc', '#2e1a24', '#a03068', '#d46a3c', '#e6a0c4'],
  ['floarea-soarelui', 'Floarea-soarelui', '#fbf5e2', '#fffdf4', '#2b2516', '#6b4a10', '#c2471f', '#e0b12f'],
  ['iarba', 'Iarbă', '#eef6ea', '#fbfff8', '#18281a', '#2e6b32', '#c25a2e', '#7cbf6b'],
  ['crin', 'Crin alb', '#f8f8f5', '#ffffff', '#23252a', '#4a4f6a', '#b24a5a', '#c7b98a'],
  ['arctic', 'Arctic', '#eef5f8', '#ffffff', '#172631', '#2c6380', '#c45a4a', '#8cc2d8'],
  ['ametist', 'Ametist', '#f5eff8', '#fefbff', '#281c31', '#6c2f8f', '#c0496a', '#b27fd0'],
];

const dark: Row[] = [
  ['noapte', 'Noapte', '#11201c', '#192c27', '#e8efe9', '#dafaad', '#f2a593', '#d9b45a'],
  ['dark', 'Întunecat', '#121212', '#1d1d1f', '#ececec', '#8ab4f8', '#f28b82', '#fdd663'],
  ['dark-violet', 'Violet întunecat', '#160f24', '#221836', '#ece6f7', '#b79cff', '#ff8fb8', '#8f7bd9'],
  ['ametist-noapte', 'Ametist de noapte', '#1a1022', '#271832', '#f1e7f6', '#d29bf0', '#ff9e7a', '#a970c9'],
  ['miezul-noptii', 'Miezul nopții', '#0e1424', '#172036', '#e3e8f4', '#7fa7ff', '#ff8f6b', '#f0c66b'],
  ['indigo', 'Indigo', '#12132a', '#1c1e3d', '#e5e6fa', '#9ea3ff', '#ff8fa3', '#6f75e0'],
  ['ocean-adanc', 'Ocean adânc', '#0b1c22', '#122a32', '#dff0f3', '#5fd3e0', '#ff9a76', '#3aa6b9'],
  ['padure-noapte', 'Pădure noaptea', '#0f1a14', '#17261d', '#e2efe5', '#7fd69b', '#f2a36b', '#c9b45a'],
  ['carbune', 'Cărbune', '#161616', '#222222', '#e6e6e6', '#e0e0e0', '#ff7a59', '#9e9e9e'],
  ['grafit', 'Grafit', '#1a1d21', '#24282e', '#e4e7eb', '#9cc3e6', '#f29a7a', '#b0b8c2'],
  ['vin', 'Vin roșu', '#1d0f13', '#2b161c', '#f3e4e8', '#ff8fa8', '#ffc27a', '#b85c74'],
  ['cafea', 'Cafea', '#1b1410', '#282019', '#efe6dd', '#e0b48a', '#ff8f6b', '#a88162'],
  ['chihlimbar', 'Chihlimbar', '#1a140b', '#261d10', '#f3eadb', '#ffc061', '#ff7f6b', '#c9944a'],
  ['smarald', 'Smarald', '#0c1a16', '#132620', '#def2ea', '#5fe0b0', '#ffa07a', '#3fb38a'],
  ['safir', 'Safir', '#0d1426', '#152038', '#e0e8f8', '#6aa8ff', '#ffb36b', '#4a7fd6'],
  ['rubin', 'Rubin', '#1c0c10', '#2a1218', '#f6e2e6', '#ff6b88', '#ffc46b', '#c2475f'],
  ['aurora', 'Aurora', '#0f1620', '#18222f', '#e3ecf3', '#7ef0c4', '#c49bff', '#5fb8ff'],
  ['cosmos', 'Cosmos', '#0d0b1a', '#18142a', '#e9e5f7', '#a98bff', '#5fd6ff', '#ff8fc7'],
  ['eclipsa', 'Eclipsă', '#0c0c0f', '#17171c', '#ececf1', '#ffb85c', '#ff6b6b', '#7f7fa0'],
  ['neon', 'Neon', '#0d0d14', '#17171f', '#ececf5', '#39f2c4', '#ff5ccd', '#f6f05c'],
  ['lavanda-noapte', 'Lavandă noaptea', '#17141f', '#221e2d', '#ebe7f3', '#c3b1f5', '#f5a3c7', '#9b8cc9'],
  ['pruna', 'Prună', '#1a1020', '#26182d', '#f1e5f3', '#e08ad8', '#ffb27a', '#9b5c9b'],
  ['mocha', 'Mocha', '#1c1715', '#29221f', '#eee5e0', '#d9a48a', '#8fd0c0', '#a8877a'],
  ['otel', 'Oțel', '#14181c', '#1e242a', '#e1e7ec', '#8fb8d4', '#f5a07a', '#6f8799'],
  ['vulcan', 'Vulcan', '#1a0f0c', '#281713', '#f5e4de', '#ff8a5c', '#ffd166', '#c45a3a'],
  ['abis', 'Abis', '#070b12', '#0f1520', '#dde6f2', '#4fc3f7', '#ff8a80', '#2f7fb0'],
  ['bronz', 'Bronz', '#19140f', '#251e17', '#efe5d8', '#d6a25f', '#7fc6c0', '#a4794a'],
  ['ardezie', 'Ardezie', '#15171a', '#1f2226', '#e3e5e8', '#b4c0cc', '#f0a58a', '#7d8894'],
  ['menta-noapte', 'Mentă noaptea', '#0f1b18', '#172824', '#e0f1ec', '#8ff0d0', '#ffb08a', '#5ab89c'],
  ['violet-neon', 'Violet neon', '#120a1f', '#1d1230', '#efe7ff', '#c77dff', '#00e0c6', '#ff7ad9'],
];

const season: Row[] = [
  ['primavara', 'Primăvară', '#f1f7ec', '#fbfff8', '#1c2a1a', '#3f7a2b', '#d0577a', '#e6c64f', '🌱'],
  ['ghiocei', 'Ghiocei', '#f0f5f2', '#ffffff', '#1b2720', '#2f6b4f', '#8aa63a', '#d7e6dc', '🤍'],
  ['livada', 'Livadă în floare', '#fbf1f4', '#fffafc', '#2c1c22', '#8e3a5c', '#5f9a3a', '#f0b6c8', '🌸'],
  ['cires', 'Cireș înflorit', '#fcf0f3', '#fffafb', '#2f1d23', '#a5385e', '#4d8a4a', '#f3b5c6', '🌸'],
  ['lalele', 'Lalele', '#fbf1ef', '#fffaf9', '#2e1c1a', '#b0303a', '#3f7d3a', '#f0a35e', '🌷'],
  ['ploaie', 'Ploaie de aprilie', '#eef3f5', '#fbfdfe', '#1a252b', '#35606f', '#b4644a', '#9cc0cc', '☔'],
  ['luna-mai', 'Luna mai', '#f6f6e7', '#fffff7', '#23261a', '#4c6a1f', '#c84f4f', '#e8c84a', '🌼'],
  ['vara', 'Vară', '#fdf6e6', '#fffdf6', '#2c2312', '#b0561a', '#1f7a8c', '#f2b632', '☀️'],
  ['la-mare', 'La mare', '#eef7f8', '#fbffff', '#12282c', '#0e6b78', '#e07a3a', '#f2d28c', '🏖️'],
  ['lan-grau', 'Lan de grâu', '#faf4e2', '#fffdf3', '#2c2414', '#7a5a16', '#b8432a', '#e0bd5a', '🌾'],
  ['maci', 'Câmp cu maci', '#fbf1ea', '#fffaf6', '#2d1c16', '#a8261f', '#3f6d2a', '#f0a35a', '🌺'],
  ['seara-vara', 'Seară de vară', '#1c1420', '#2a1d2d', '#f5e6ec', '#ffab7a', '#ff7fae', '#ffd27a', '🌅'],
  ['noapte-vara', 'Noapte de vară', '#0f1628', '#19213a', '#e4e9f6', '#ffd27a', '#9cc2ff', '#7f8fd6', '✨'],
  ['munte-vara', 'Munte vara', '#edf4ef', '#fafffb', '#18261d', '#2f5e40', '#c0603a', '#8bb39b', '⛰️'],
  ['toamna', 'Toamnă', '#f8efe3', '#fffaf3', '#2e2016', '#9a4416', '#6b7a1f', '#d89a3a', '🍂'],
  ['frunze', 'Frunze ruginii', '#f7ece2', '#fffaf5', '#2f1d14', '#8f3412', '#a8761a', '#d97a3a', '🍁'],
  ['cules-vie', 'Culesul viei', '#f5eef3', '#fefafd', '#2a1a26', '#6b2a5a', '#8a7a1f', '#b07aa8', '🍇'],
  ['recolta', 'Recoltă', '#faf0e4', '#fffaf3', '#2e2015', '#b0561a', '#5f6d22', '#e0a040', '🧺'],
  ['ceata', 'Ceață de noiembrie', '#eef0f0', '#fbfbfb', '#22272a', '#4a5a63', '#9a5a46', '#a9b4b8', '🌫️'],
  ['noapte-toamna', 'Noapte de toamnă', '#17120e', '#231b15', '#f1e6da', '#f0a35a', '#d76b4a', '#b5874f', '🌙'],
  ['iarna', 'Iarnă', '#eef3f8', '#ffffff', '#18222e', '#2b4f78', '#b23b3b', '#9cc0e0', '❄️'],
  ['zapada', 'Zăpadă', '#f3f6f9', '#ffffff', '#1d2530', '#3b5675', '#c24a4a', '#c9d8e6', '☃️'],
  ['ger', 'Ger', '#ebf4f8', '#fbfeff', '#142530', '#1d5f80', '#b5455a', '#7fc8e0', '🧊'],
  ['noapte-iarna', 'Noapte de iarnă', '#0c1320', '#141d2e', '#e3ebf5', '#a8cdf0', '#ff9a9a', '#7aa0c8', '🌌'],
  ['brazi', 'Brazi înzăpeziți', '#eff4f1', '#fcfffd', '#172520', '#1f4f3a', '#a83a32', '#b9d3c6', '🌲'],
  ['gura-sobei', 'La gura sobei', '#1a110c', '#281a12', '#f3e6da', '#ffad66', '#ff7a5c', '#c98a4a', '🔥'],
  ['dimineata', 'Dimineață', '#fbf4ec', '#fffcf8', '#2b221c', '#6a4a8a', '#d0703a', '#f0b27a', '🌄'],
  ['amurg', 'Amurg', '#1d1522', '#2a1f30', '#f2e7ee', '#ff9f7a', '#c99bff', '#f5c97a', '🌆'],
  ['furtuna', 'Furtună de vară', '#13171d', '#1d232b', '#e2e8ef', '#8fb3d9', '#f5c84a', '#6f8aa6', '⛈️'],
  ['curcubeu', 'Curcubeu', '#f6f4fb', '#ffffff', '#22203a', '#4b3fa0', '#e0573a', '#2fa37a', '🌈'],
];

const holiday: Row[] = [
  ['craciun', 'Crăciun', '#f6efe6', '#fffaf3', '#2a1c18', '#1f5a3a', '#b3242c', '#d4a23a', '🎄'],
  ['noapte-craciun', 'Noapte de Crăciun', '#0e1a14', '#16261e', '#f0ebe2', '#e8c25a', '#ff6b6b', '#6fbf8f', '🌟'],
  ['mos-craciun', 'Moș Crăciun', '#fbf0ee', '#fffaf9', '#2c1a18', '#a8202a', '#2f6b3a', '#e9c46a', '🎅'],
  ['colinde', 'Colinde', '#f4efe6', '#fffbf4', '#2a2118', '#7a2a1a', '#2f5a3a', '#d0a24a', '🔔'],
  ['revelion', 'Revelion', '#0e0d18', '#191727', '#ecebf5', '#f2c84a', '#ff6fb0', '#8ad8ff', '🎆'],
  ['boboteaza', 'Boboteaza', '#eef4f9', '#ffffff', '#172533', '#24527e', '#b0423a', '#9cc8ea', '💧'],
  ['mica-unire', 'Mica Unire (24 ian.)', '#f5f3ee', '#ffffff', '#1a1f33', '#002b7f', '#ce1126', '#fcd116', '🇷🇴'],
  ['dragobete', 'Dragobete', '#fbeff2', '#fffafb', '#2e1a20', '#a62a4c', '#e07a3a', '#f2a8bc', '💞'],
  ['valentin', 'Valentine’s Day', '#fdeff2', '#fffafb', '#301a20', '#c2185b', '#e65a3a', '#f8b6c8', '💘'],
  ['martisor', 'Mărțișor', '#fbf4f4', '#ffffff', '#2b1c1c', '#b01e2e', '#6b6b6b', '#f0c0c0', '🤍'],
  ['8-martie', '8 Martie', '#fbf0f5', '#fffafc', '#2e1a26', '#9c2f6e', '#4f8a3a', '#f2b0d0', '💐'],
  ['florii', 'Florii', '#f0f6ec', '#fbfff8', '#1c2a19', '#3c6e2a', '#b85a8a', '#d8c26a', '🌿'],
  ['paste', 'Paște', '#f6f3ea', '#fffdf6', '#2a2418', '#6a3a8a', '#c83a3a', '#e9c44a', '🐣'],
  ['oua-rosii', 'Ouă roșii', '#fbf0ec', '#fffaf8', '#2c1a16', '#a6231f', '#3f6d2a', '#f0b85a', '🥚'],
  ['ziua-pamantului', 'Ziua Pământului', '#eef5ee', '#fbfffb', '#172818', '#2a6a3a', '#2a6a9a', '#a8c86a', '🌍'],
  ['1-mai', '1 Mai', '#f4f6ea', '#fffff8', '#22261a', '#3f6a2a', '#c4402f', '#e6c04a', '🌷'],
  ['noaptea-muzeelor', 'Noaptea Muzeelor', '#15130f', '#211e18', '#eee8dc', '#d8b46a', '#c86a5a', '#8f8a7a', '🏛️'],
  ['1-iunie', '1 Iunie', '#f2f6fb', '#ffffff', '#1a2233', '#2f5bb0', '#e0503a', '#f2c23a', '🎈'],
  ['ziua-iei', 'Ziua Iei (24 iun.)', '#f7f3ea', '#fffdf7', '#231d18', '#1f3a5f', '#b3262c', '#c9a24a', '👚'],
  ['sanziene', 'Sânziene', '#f8f5e3', '#fffef5', '#262414', '#5a6a1a', '#c0502a', '#f0d04a', '🌼'],
  ['ziua-imnului', 'Ziua Imnului (29 iul.)', '#f3f5f9', '#ffffff', '#1a2030', '#1d3f8f', '#c4162a', '#e0b81a', '🎶'],
  ['limba-romana', 'Limba Română (31 aug.)', '#f6f2ea', '#fffdf7', '#24201a', '#5a2a1a', '#1f4f7a', '#c9a24a', '📖'],
  ['sfanta-maria', 'Sfânta Maria', '#eef3f9', '#ffffff', '#18233a', '#2b4a8a', '#b0623a', '#c9b25a', '🕊️'],
  ['prima-zi-scoala', 'Prima zi de școală', '#f5f4ee', '#fffefa', '#22231d', '#2d4a7a', '#c04a2a', '#e0b23a', '📚'],
  ['halloween', 'Halloween', '#141016', '#201a22', '#f0e9e4', '#ff8c2e', '#a66bff', '#6fcf5f', '🎃'],
  ['sf-andrei', 'Sfântul Andrei', '#131619', '#1d2125', '#e6e9ec', '#c8d3dc', '#e0685a', '#8fa0ad', '🐺'],
  ['1-decembrie', '1 Decembrie', '#f4f5f9', '#ffffff', '#1a1f33', '#002b7f', '#ce1126', '#fcd116', '🇷🇴'],
  ['mos-nicolae', 'Moș Nicolae', '#f3f2f7', '#ffffff', '#1e1d2c', '#3a2f7a', '#b8262f', '#d8b25a', '👢'],
  ['aniversare', 'Aniversare', '#fbf3f7', '#ffffff', '#2c1d26', '#8a2f7a', '#f0a020', '#5fb8c8', '🎂'],
  ['nunta', 'Nuntă', '#f8f5f0', '#ffffff', '#262320', '#7a6a4a', '#b04a5a', '#d8c49a', '💍'],
];

const christmas: Row[] = [
  ['brad-craciun', 'Brad de Crăciun', '#f3f0e6', '#fffcf5', '#1e2a22', '#1b5135', '#b8262c', '#d6a737', '🎄'],
  ['ninsoare', 'Ninsoare de Crăciun', '#eef3f7', '#ffffff', '#1a2530', '#24476b', '#b8262c', '#7fa9cf', '❄️'],
  ['globuri', 'Globuri', '#14101c', '#201a2b', '#f1ebf5', '#f2c14e', '#e5484d', '#6fc2a0', '🎁'],
  ['vasc', 'Vâsc și ilice', '#f4f1e8', '#fffdf7', '#1f2a20', '#2d5a34', '#b3242c', '#8fb36a', '🌿'],
  ['turta-dulce', 'Turtă dulce', '#f6ede3', '#fffaf4', '#2e2016', '#7a4a2a', '#b8323a', '#e0b46a', '🍪'],
  ['craciun-alb', 'Crăciun alb', '#f4f7fa', '#ffffff', '#1c2430', '#3a5577', '#c0392b', '#a9c4dc', '☃️'],
  ['steaua', 'Steaua sus răsare', '#0d1326', '#151d36', '#e8ecf7', '#f5cf5a', '#ff8a7a', '#8fb0ff', '⭐'],
  ['sanie', 'Sania lui Moș Crăciun', '#1a0d10', '#281418', '#f6e6e8', '#ff6b6b', '#f5cf5a', '#7fd0a0', '🛷'],
  ['catifea-rosie', 'Catifea roșie', '#1c0a0d', '#2a1115', '#f5e3e5', '#e8c25a', '#e0434f', '#5fb88a', '🎀'],
  ['padure-iarna', 'Pădure de iarnă', '#0d1a15', '#14261f', '#e3efe8', '#a8e0c0', '#ff7f7f', '#e8c96a', '🌲'],
  ['ajun', 'Ajunul Crăciunului', '#12121e', '#1c1c2c', '#ecebf4', '#ffd27a', '#ff6f6f', '#a3c4ff', '🕯️'],
  ['cadouri', 'Cadouri', '#fbf1f0', '#fffafa', '#2c1a1a', '#a3202a', '#2f6b45', '#e9b949', '🎁'],
];

const easter: Row[] = [
  ['oua-incondeiate', 'Ouă încondeiate', '#f7f2e8', '#fffdf7', '#261d18', '#7a1f1f', '#c9332b', '#d9a43a', '🥚'],
  ['iepuras', 'Iepurașul', '#f6f1f8', '#fffcff', '#2a2230', '#6a4a9a', '#d0607f', '#7fc4a0', '🐰'],
  ['puisori', 'Puișori', '#fbf7e4', '#fffef6', '#2a2614', '#7a5a0c', '#e08a2a', '#f2d04a', '🐣'],
  ['matisori', 'Mâțișori', '#f1f5ec', '#fbfff8', '#1c2a1b', '#4a6a2e', '#a8789a', '#b9c79a', '🌿'],
  ['pastel-paste', 'Pastel de Paște', '#f4f2fa', '#fffeff', '#262338', '#5b56a8', '#e2779a', '#8fd3c0', '🌷'],
  ['cozonac', 'Cozonac', '#f8efe1', '#fffaf2', '#2d2216', '#7a4f20', '#b8462e', '#e0b45a', '🍞'],
  ['lumina-invierii', 'Lumina Învierii', '#14110b', '#211c12', '#f3ecdc', '#ffd36a', '#ff8a6a', '#b9d08a', '🕯️'],
  ['oua-noapte', 'Ouă roșii în noapte', '#170d0d', '#241414', '#f5e4e2', '#ff7a6e', '#f2c75a', '#9fd08f', '🥚'],
  ['gradina-paste', 'Grădina de Paște', '#eef6ee', '#fbfffb', '#1a2a1c', '#2f6a3a', '#d0607a', '#f0c64a', '🌼'],
  ['lalele-paste', 'Lalele de Paște', '#fbf0f2', '#fffafb', '#2e1a20', '#a2304e', '#3f7d3a', '#f3b14e', '🌷'],
  ['mielusel', 'Mielușel', '#f5f5f2', '#ffffff', '#24262a', '#4f5a6e', '#c46a7a', '#a8c8a0', '🐑'],
  ['zori-paste', 'Zori de Paște', '#1a1420', '#271e2f', '#f2e9f2', '#f5b6d4', '#ffd27a', '#a8d8c0', '🌅'],
];

const newyear: Row[] = [
  ['artificii', 'Artificii', '#0b0b18', '#161628', '#ecebf7', '#ffcf4a', '#ff5fa2', '#5fd6ff', '🎆'],
  ['sampanie', 'Șampanie', '#14110a', '#211c11', '#f3ecdc', '#e9c86a', '#f5e6b0', '#c9a24a', '🥂'],
  ['confetti', 'Confetti', '#f7f5fb', '#ffffff', '#231f33', '#4a3aa0', '#e0457a', '#f2b62e', '🎉'],
  ['ora-12', 'Ora 12', '#0c0f1c', '#151a2e', '#e6eaf7', '#c9d4ff', '#ff7a90', '#ffd56a', '🕛'],
  ['auriu', 'Auriu și negru', '#0e0d0b', '#1a1815', '#f0ebe0', '#e0b84a', '#f5d98a', '#9a8a6a', '✨'],
  ['argintiu', 'Argintiu', '#101216', '#1b1e24', '#e8ebef', '#c8d0da', '#ff8fa8', '#8fb8e0', '🪩'],
  ['bal', 'Bal de Revelion', '#170b1c', '#24122c', '#f4e6f6', '#e08ad8', '#ffd06a', '#7fd8f0', '💃'],
  ['petrecere', 'Petrecere', '#fbf3ea', '#fffbf6', '#2c2018', '#b03a5a', '#2f7ac0', '#f2b02e', '🥳'],
  ['sclipici', 'Sclipici', '#120d1c', '#1d162b', '#efe8f7', '#b79cff', '#ffd36a', '#ff8fc7', '✨'],
  ['plugusor', 'Plugușorul', '#f5f0e4', '#fffcf5', '#231e16', '#6a3a1a', '#b3262c', '#d8a83a', '🔔'],
  ['capra', 'Capra și Ursul', '#f3efe8', '#fffcf7', '#24201c', '#5a3020', '#c43a2a', '#2f6a5a', '🐐'],
  ['la-multi-ani', 'La mulți ani!', '#f2f6fb', '#ffffff', '#1a2233', '#22489a', '#e0503a', '#f2c23a', '🎊'],
];

// Modelul de fundal al temelor festive.
const patterns: Record<string, Pattern> = {
  'craciun': 'snow', 'noapte-craciun': 'stars', 'mos-craciun': 'ornaments', 'colinde': 'stars', 'revelion': 'fireworks',
  'paste': 'eggs-folk', 'oua-rosii': 'eggs', 'florii': 'willow', 'aniversare': 'confetti', '1-iunie': 'confetti',
  'iarna': 'snow', 'zapada': 'snow', 'ger': 'snow', 'noapte-iarna': 'stars', 'brazi': 'trees', 'primavara': 'flowers',
  'livada': 'flowers', 'cires': 'flowers', 'noapte-vara': 'stars',
  'brad-craciun': 'trees', 'ninsoare': 'snow', 'globuri': 'ornaments', 'vasc': 'holly', 'turta-dulce': 'stars', 'craciun-alb': 'snow',
  'steaua': 'stars', 'sanie': 'snow', 'catifea-rosie': 'ornaments', 'padure-iarna': 'trees', 'ajun': 'stars', 'cadouri': 'ornaments',
  'oua-incondeiate': 'eggs-folk', 'iepuras': 'eggs', 'puisori': 'eggs', 'matisori': 'willow', 'pastel-paste': 'flowers', 'cozonac': 'eggs',
  'lumina-invierii': 'stars', 'oua-noapte': 'eggs-folk', 'gradina-paste': 'flowers', 'lalele-paste': 'flowers', 'mielusel': 'willow', 'zori-paste': 'eggs',
  'artificii': 'fireworks', 'sampanie': 'bubbles', 'confetti': 'confetti', 'ora-12': 'stars', 'auriu': 'stars', 'argintiu': 'confetti',
  'bal': 'streamers', 'petrecere': 'confetti', 'sclipici': 'stars', 'plugusor': 'stars', 'capra': 'streamers', 'la-multi-ani': 'fireworks',
};

// ---------- 100 de teme luminoase și 100 întunecate, pe familii de culori ----------
export const families: {id: string; label: string; hue: number; sat: number; light: string[]; dark: string[]}[] = [
  {id: 'violet', label: 'Violet', hue: 272, sat: 55,
    light: ['Violet regal', 'Viorele', 'Iris', 'Orhidee', 'Glicină', 'Levănțică', 'Mov prăfuit', 'Ametist pal', 'Liliac de grădină', 'Violet de câmp'],
    dark: ['Violet de miezul nopții', 'Iris nocturn', 'Orhidee neagră', 'Mov adânc', 'Ametist întunecat', 'Prună neagră', 'Catifea violet', 'Nebuloasă', 'Violet electric', 'Umbră de liliac']},
  {id: 'albastru', label: 'Albastru', hue: 215, sat: 60,
    light: ['Albastru de Voroneț', 'Cer senin', 'Albastru marin', 'Cobalt', 'Albăstrele', 'Azuriu', 'Safir pal', 'Albastru de ie', 'Dunărea', 'Bleu'],
    dark: ['Albastru de noapte', 'Bleumarin', 'Cobalt adânc', 'Cer înstelat', 'Abis albastru', 'Denim', 'Safir închis', 'Albastru polar', 'Ultramarin', 'Ocean nocturn']},
  {id: 'turcoaz', label: 'Turcoaz', hue: 182, sat: 55,
    light: ['Turcoaz pal', 'Lagună', 'Apă de izvor', 'Cyan', 'Marea Neagră', 'Petrol', 'Acvamarin', 'Jad', 'Gheață verde', 'Lac de munte'],
    dark: ['Lagună nocturnă', 'Turcoaz adânc', 'Petrol închis', 'Jad întunecat', 'Adâncuri', 'Cyan electric', 'Apă neagră', 'Acvamarin nocturn', 'Recif', 'Delta noaptea']},
  {id: 'verde', label: 'Verde', hue: 140, sat: 45,
    light: ['Verde crud', 'Brad', 'Smarald pal', 'Frunză', 'Mușchi', 'Mentă sălbatică', 'Pajiște', 'Codru', 'Salcie', 'Livadă verde'],
    dark: ['Codru negru', 'Brad noaptea', 'Smarald adânc', 'Mușchi umbrit', 'Verde de sticlă', 'Junglă', 'Mentă nocturnă', 'Pin', 'Iederă', 'Licurici']},
  {id: 'galben', label: 'Galben', hue: 46, sat: 65,
    light: ['Șofran', 'Galben de grâu', 'Muștar', 'Polen', 'Lămâiță', 'Chihlimbar pal', 'Miere de salcâm', 'Pai', 'Gălbenele', 'Soare de amiază'],
    dark: ['Aur vechi', 'Miere întunecată', 'Șofran nocturn', 'Lumânare', 'Chihlimbar adânc', 'Felinar', 'Muștar închis', 'Galben de lună', 'Fulger', 'Spic noaptea']},
  {id: 'portocaliu', label: 'Portocaliu', hue: 24, sat: 65,
    light: ['Caisă', 'Mandarină', 'Dovleac', 'Cărămidă', 'Teracotă', 'Portocală', 'Chihlimbar cald', 'Ardei copt', 'Apus de toamnă', 'Rugină'],
    dark: ['Jar', 'Foc de tabără', 'Cărămidă arsă', 'Tăciune', 'Rugină întunecată', 'Dovleac noaptea', 'Lavă', 'Apus întunecat', 'Teracotă închisă', 'Flacără']},
  {id: 'rosu', label: 'Roșu', hue: 356, sat: 62,
    light: ['Roșu de ie', 'Rodie', 'Zmeură', 'Cireașă coaptă', 'Vin fiert', 'Mac', 'Carmin', 'Măceșe', 'Coacăze', 'Bujor roșu'],
    dark: ['Vin negru', 'Rubin adânc', 'Vișiniu', 'Rodie coaptă', 'Carmin închis', 'Mac noaptea', 'Bordo', 'Cireașă neagră', 'Coral întunecat', 'Roșu de catifea']},
  {id: 'roz', label: 'Roz', hue: 330, sat: 58,
    light: ['Roz pal', 'Trandafir sălbatic', 'Bomboană', 'Magnolie', 'Flamingo', 'Fucsia', 'Roz prăfuit', 'Petale', 'Căpșună', 'Cireș japonez'],
    dark: ['Roz neon', 'Fucsia nocturn', 'Magenta', 'Bomboană noaptea', 'Trandafir negru', 'Flamingo noaptea', 'Petale umbrite', 'Roz electric', 'Orhidee roz', 'Zmeură închisă']},
  {id: 'maro', label: 'Maro', hue: 28, sat: 32,
    light: ['Nucă', 'Castană', 'Ciocolată', 'Lemn de stejar', 'Cafea turcească', 'Scorțișoară', 'Lut', 'Pâine coaptă', 'Alună', 'Tutun'],
    dark: ['Espresso', 'Ciocolată amăruie', 'Nuc închis', 'Tutun întunecat', 'Castană coaptă', 'Lemn ars', 'Cacao', 'Piele', 'Pământ', 'Scorțișoară noaptea']},
  {id: 'gri', label: 'Gri', hue: 215, sat: 8,
    light: ['Piatră', 'Argint', 'Fum', 'Grafit pal', 'Beton', 'Ceață', 'Cenușă', 'Perlă', 'Plumb', 'Granit'],
    dark: ['Antracit', 'Plumb noaptea', 'Fum de cărbune', 'Granit negru', 'Asfalt', 'Oțel întunecat', 'Ardezie neagră', 'Cenușă caldă', 'Grafit adânc', 'Noapte fără lună']},
];

function hsl(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

const hueShift = [0, -10, 8, -4, 14, -16, 4, 18, -8, 10];
const accentTurn = [150, 180, 200, 30, -30, 120, 160, 190, 40, -40];

function generated(mode: 'light' | 'dark'): Theme[] {
  return families.flatMap(family => (mode === 'light' ? family.light : family.dark).map((name, i): Theme => {
    const h = family.hue + hueShift[i];
    const sat = family.sat * (0.8 + (i % 4) * 0.08);
    const tint = Math.min(40, family.sat * 0.55);
    const accentHue = h + accentTurn[i];
    const common = {id: `${mode === 'light' ? 'l' : 'd'}-${family.id}-${i + 1}`, name, group: mode, mode, family: family.id};
    return mode === 'light' ? {
      ...common,
      bg: hsl(h, tint, 95.5 - (i % 3)), surface: hsl(h, tint * 0.6, 99.3), ink: hsl(h, Math.min(30, family.sat * 0.45), 12),
      primary: hsl(h, sat, 24 + (i % 5) * 2.4), accent: hsl(accentHue, 62, 44), secondary: hsl(h + 35, Math.max(25, family.sat * 0.7), 60),
    } : {
      ...common,
      bg: hsl(h, tint * 0.8, 6.5 + (i % 3)), surface: hsl(h, tint * 0.8, 11.5 + (i % 3)), ink: hsl(h, 22, 92),
      primary: hsl(h, Math.min(85, sat + 10), 68 + (i % 4) * 4), accent: hsl(accentHue, 80, 70), secondary: hsl(h + 35, Math.max(25, family.sat * 0.6), 60),
    };
  }));
}

function build(rows: Row[], group: ThemeGroup): Theme[] {
  return rows.map(([id, name, bg, surface, ink, primary, accent, secondary, emoji]) => ({
    id, name, group, mode: luminance(bg) < 0.2 ? 'dark' : 'light', bg, surface, ink, primary, accent, secondary, emoji, pattern: patterns[id],
  }));
}

export const themes: Theme[] = [
  ...build(light, 'light'), ...generated('light'), ...build(dark, 'dark'), ...generated('dark'),
  ...build(season, 'season'), ...build(holiday, 'holiday'),
  ...build(christmas, 'christmas'), ...build(easter, 'easter'), ...build(newyear, 'newyear'),
];
export const DEFAULT_THEME = 'padure';
const byId = new Map(themes.map(theme => [theme.id, theme]));
export function getTheme(id: string | null | undefined): Theme { return byId.get(id || '') || byId.get(DEFAULT_THEME)!; }

// ---------- Culori ----------
function rgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
function toHex([r, g, b]: number[]) { return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); }
/** Amestecă a cu b; amount = cât din b. */
export function mix(a: string, b: string, amount: number) {
  const x = rgb(a), y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * amount));
}
export function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** Întunecă sau luminează culoarea până atinge contrastul minim față de fundal. */
function readable(color: string, background: string, minimum = 4.5) {
  const target = luminance(background) > 0.4 ? '#000000' : '#ffffff';
  let result = color;
  for (let step = 0.05; contrast(result, background) < minimum && step <= 1; step += 0.05) result = mix(color, target, step);
  return result;
}

function motif(fill: string, eye: string, cross: string) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='36' height='18' viewBox='0 0 36 18'><path d='M18 2l7 7-7 7-7-7z' fill='${fill}'/><path d='M18 6l3 3-3 3-3-3z' fill='${eye}'/><path d='M17 8h2v2h-2z' fill='${fill}'/><g fill='${cross}'><path d='M2 8h5v2H2zM3.5 6.5h2v5h-2zM29 8h5v2h-5zM30.5 6.5h2v5h-2z'/></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// ---------- Modele de fundal (plăci SVG de 160×160 care se repetă) ----------
const r1 = (n: number) => Math.round(n * 10) / 10;
function snowflake(x: number, y: number, r: number, c: string) {
  const arms = [0, 60, 120].map(deg => {
    const a = deg * Math.PI / 180, dx = Math.cos(a) * r, dy = Math.sin(a) * r;
    return `M${r1(x - dx)} ${r1(y - dy)}L${r1(x + dx)} ${r1(y + dy)}`;
  }).join('');
  return `<path d='${arms}' stroke='${c}' stroke-width='1.6' stroke-linecap='round' fill='none'/><circle cx='${x}' cy='${y}' r='${r1(r / 4)}' fill='${c}'/>`;
}
function sparkle(x: number, y: number, r: number, c: string) {
  return `<path d='M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z' fill='${c}'/>`;
}
function egg(x: number, y: number, c: string, band: string, folk: boolean, tilt: number) {
  const decor = folk
    ? `<path d='M${x - 9} ${y}l3-3 3 3 3-3 3 3 3-3 3 3' stroke='${band}' stroke-width='1.6' fill='none'/><path d='M${x} ${y - 9}l2.5 2.5-2.5 2.5-2.5-2.5z' fill='${band}'/>`
    : `<path d='M${x - 9.5} ${y + 1}h19' stroke='${band}' stroke-width='2.2'/>`;
  return `<g transform='rotate(${tilt} ${x} ${y})'><ellipse cx='${x}' cy='${y}' rx='10' ry='13' fill='${c}'/>${decor}</g>`;
}
function flower(x: number, y: number, c: string, center: string) {
  const petals = [0, 72, 144, 216, 288].map(deg => {
    const a = deg * Math.PI / 180;
    return `<circle cx='${r1(x + Math.cos(a) * 6)}' cy='${r1(y + Math.sin(a) * 6)}' r='4.5' fill='${c}'/>`;
  }).join('');
  return petals + `<circle cx='${x}' cy='${y}' r='3' fill='${center}'/>`;
}
function burst(x: number, y: number, r: number, c: string) {
  let d = '', dots = '';
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, cos = Math.cos(a), sin = Math.sin(a);
    d += `M${r1(x + cos * r * .35)} ${r1(y + sin * r * .35)}L${r1(x + cos * r * .8)} ${r1(y + sin * r * .8)}`;
    dots += `<circle cx='${r1(x + cos * r)}' cy='${r1(y + sin * r)}' r='1.6' fill='${c}'/>`;
  }
  return `<path d='${d}' stroke='${c}' stroke-width='1.6' stroke-linecap='round'/>` + dots;
}
function ornament(x: number, y: number, c: string, shine: string) {
  return `<path d='M${x} 0V${y - 12}' stroke='${c}' stroke-width='1' opacity='.7'/><rect x='${x - 3}' y='${y - 13}' width='6' height='4' rx='1' fill='${c}'/>`
    + `<circle cx='${x}' cy='${y}' r='10' fill='${c}'/><path d='M${x - 9} ${y + 1}q9 -5 18 0' stroke='${shine}' stroke-width='1.5' fill='none' opacity='.7'/>`;
}
function tree(x: number, y: number, k: number, c: string, star: string) {
  return `<path d='M${x} ${y - 20 * k}l${12 * k} ${16 * k}h${-6 * k}l${9 * k} ${12 * k}h${-30 * k}l${9 * k} ${-12 * k}h${-6 * k}z' fill='${c}'/>`
    + `<rect x='${x - 2 * k}' y='${y + 8 * k}' width='${4 * k}' height='${5 * k}' fill='${c}'/>` + sparkle(x, y - 22 * k, 4 * k, star);
}
function holly(x: number, y: number, leaf: string, berry: string) {
  return `<ellipse cx='${x - 9}' cy='${y}' rx='10' ry='4.5' transform='rotate(-25 ${x - 9} ${y})' fill='${leaf}'/><ellipse cx='${x + 9}' cy='${y}' rx='10' ry='4.5' transform='rotate(25 ${x + 9} ${y})' fill='${leaf}'/>`
    + `<circle cx='${x - 3}' cy='${y + 4}' r='3.2' fill='${berry}'/><circle cx='${x + 3}' cy='${y + 4}' r='3.2' fill='${berry}'/><circle cx='${x}' cy='${y - 1}' r='3.2' fill='${berry}'/>`;
}
function branch(x1: number, y1: number, x2: number, y2: number, stem: string, bud: string) {
  const buds = [0.2, 0.4, 0.6, 0.8].map(t => `<ellipse cx='${r1(x1 + (x2 - x1) * t + 5)}' cy='${r1(y1 + (y2 - y1) * t)}' rx='3.5' ry='5.5' fill='${bud}'/>`).join('');
  return `<path d='M${x1} ${y1}Q${x1 + 30} ${(y1 + y2) / 2} ${x2} ${y2}' stroke='${stem}' stroke-width='1.8' fill='none'/>` + buds;
}

function patternSvg(kind: Pattern, a: string, b: string, c: string, bg: string): string {
  switch (kind) {
    case 'snow': return snowflake(28, 30, 11, b) + snowflake(112, 54, 7, c) + snowflake(66, 118, 13, b) + snowflake(140, 136, 6, c)
      + `<g fill='${b}'><circle cx='90' cy='18' r='2'/><circle cx='20' cy='92' r='2.5'/><circle cx='138' cy='96' r='1.8'/><circle cx='44' cy='154' r='1.8'/></g>`;
    case 'stars': return sparkle(30, 34, 9, a) + sparkle(118, 26, 6, b) + sparkle(84, 96, 12, b) + sparkle(22, 128, 6, c) + sparkle(140, 132, 8, a)
      + `<g fill='${b}'><circle cx='60' cy='60' r='1.6'/><circle cx='140' cy='76' r='1.4'/><circle cx='54' cy='148' r='1.6'/></g>`;
    case 'ornaments': return ornament(34, 38, a, bg) + ornament(96, 70, b, bg) + ornament(140, 30, c, bg) + ornament(58, 128, c, bg) + ornament(128, 140, a, bg);
    case 'trees': return tree(34, 40, 1, c, b) + tree(118, 30, 0.7, c, b) + tree(80, 118, 1.2, c, b) + tree(148, 132, 0.6, c, b) + tree(16, 142, 0.7, c, b);
    case 'holly': return holly(40, 40, c, a) + holly(120, 100, c, a) + holly(70, 140, c, a) + holly(140, 24, c, a);
    case 'eggs': return egg(34, 36, a, bg, false, -15) + egg(116, 30, b, bg, false, 12) + egg(76, 104, c, bg, false, -6) + egg(140, 128, a, bg, false, 18) + egg(22, 140, b, bg, false, 8);
    case 'eggs-folk': return egg(36, 38, a, bg, true, -12) + egg(118, 44, c, bg, true, 10) + egg(72, 120, a, bg, true, 6) + egg(146, 138, b, bg, true, -14);
    case 'flowers': return flower(30, 32, a, b) + flower(118, 40, b, a) + flower(74, 110, c, b) + flower(144, 138, a, b) + flower(18, 140, b, c)
      + `<g fill='${c}'><circle cx='80' cy='22' r='2'/><circle cx='130' cy='92' r='2'/></g>`;
    case 'willow': return branch(20, 150, 60, 10, c, b) + branch(100, 160, 140, 60, c, b);
    case 'fireworks': return burst(40, 42, 24, a) + burst(124, 104, 30, b) + burst(36, 136, 14, c) + sparkle(128, 26, 5, b) + sparkle(84, 74, 4, a);
    case 'confetti': {
      const colors = [a, b, c];
      const bits = [[20, 18, 20], [58, 40, -30], [104, 14, 45], [140, 46, 10], [30, 76, -50], [86, 86, 30], [128, 92, -20], [16, 124, 60], [62, 136, -10], [110, 128, 70], [146, 150, 25], [44, 104, 0]];
      return bits.map(([x, y, rot], i) => i % 3 === 2
        ? `<circle cx='${x}' cy='${y}' r='3' fill='${colors[i % 3]}'/>`
        : `<rect x='${x - 5}' y='${y - 2}' width='10' height='4' rx='1' fill='${colors[i % 3]}' transform='rotate(${rot} ${x} ${y})'/>`).join('');
    }
    case 'bubbles': return [[24, 30, 8], [70, 16, 4], [118, 40, 11], [150, 88, 5], [40, 96, 6], [92, 116, 9], [24, 148, 4], [136, 144, 7], [64, 64, 3]]
      .map(([x, y, r], i) => `<circle cx='${x}' cy='${y}' r='${r}' fill='none' stroke='${i % 2 ? a : b}' stroke-width='1.5'/><circle cx='${r1(x - r * .35)}' cy='${r1(y - r * .35)}' r='${r1(Math.max(1, r * .18))}' fill='${a}'/>`).join('');
    case 'streamers': return `<path d='M-10 30c20-16 40 16 60 0s40 16 60 0 40 16 60 0' stroke='${a}' stroke-width='2.4' fill='none'/>`
      + `<path d='M-10 96c20-16 40 16 60 0s40 16 60 0 40 16 60 0' stroke='${b}' stroke-width='2.4' fill='none'/>`
      + `<path d='M-10 150c20-12 40 12 60 0s40 12 60 0 40 12 60 0' stroke='${c}' stroke-width='2' fill='none'/>`
      + sparkle(30, 62, 5, b) + sparkle(116, 128, 6, a) + sparkle(136, 58, 4, c);
  }
}

export function patternUrl(theme: Theme) {
  if (!theme.pattern) return 'none';
  const opacity = theme.mode === 'dark' ? 0.2 : 0.17;
  const body = patternSvg(theme.pattern, theme.accent, theme.secondary, theme.primary, theme.bg);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'><g opacity='${opacity}'>${body}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function derive(theme: Theme): Record<string, string> {
  const {bg, surface, ink, primary, accent, secondary} = theme;
  const dark = theme.mode === 'dark';
  const onColor = (color: string) => contrast(color, '#ffffff') >= contrast(color, '#14110f') ? '#ffffff' : '#14110f';
  const heroBg = dark ? mix(bg, primary, 0.16) : luminance(primary) < 0.12 ? primary : mix(primary, '#000000', 0.35);
  const heroInk = dark ? ink : '#fbf8f2';
  const success = dark ? '#6fcf97' : '#2c6e49';
  return {
    '--linen': bg,
    '--linen-deep': mix(bg, ink, dark ? 0.07 : 0.05),
    '--paper': surface,
    '--ink': ink,
    '--muted': readable(mix(ink, surface, 0.38), surface),
    '--line': mix(surface, ink, dark ? 0.14 : 0.12),
    '--line-strong': mix(surface, ink, dark ? 0.28 : 0.24),
    '--primary': primary,
    '--primary-hover': mix(primary, dark ? '#ffffff' : '#000000', 0.15),
    '--primary-ink': onColor(primary),
    '--primary-soft': mix(surface, primary, dark ? 0.2 : 0.12),
    '--primary-text': readable(primary, surface),
    '--red': readable(accent, surface),
    '--red-fill': accent,
    '--red-ink': onColor(accent),
    '--red-soft': mix(surface, accent, dark ? 0.2 : 0.12),
    '--ochre': secondary,
    '--ochre-soft': mix(surface, secondary, dark ? 0.2 : 0.16),
    '--success': readable(success, surface),
    '--success-soft': mix(surface, success, 0.15),
    '--hero-bg': heroBg,
    '--hero-ink': heroInk,
    '--hero-accent': readable(dark ? primary : mix(accent, '#ffffff', 0.55), heroBg, 3.5),
    '--hero-accent-2': readable(dark ? accent : mix(secondary, '#ffffff', 0.45), heroBg, 3.5),
    '--motif': motif(accent, bg, dark ? secondary : primary),
    '--pattern': patternUrl(theme),
    '--shadow': dark ? '0 1px 2px rgb(0 0 0 / 30%), 0 6px 20px rgb(0 0 0 / 25%)' : '0 1px 2px rgb(29 43 37 / 5%), 0 6px 20px rgb(29 43 37 / 6%)',
    '--shadow-lg': dark ? '0 2px 4px rgb(0 0 0 / 35%), 0 18px 48px rgb(0 0 0 / 40%)' : '0 2px 4px rgb(29 43 37 / 6%), 0 18px 48px rgb(29 43 37 / 12%)',
  };
}

const STORAGE_KEY = 'liberi.theme';

/** Aplică tema pe toată pagina și o ține minte pe dispozitiv pentru ecranul de logare. */
export function applyTheme(id: string | null | undefined, remember = true) {
  const theme = getTheme(id);
  const root = document.documentElement;
  for (const [name, value] of Object.entries(derive(theme))) root.style.setProperty(name, value);
  root.style.colorScheme = theme.mode;
  root.dataset.mode = theme.mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.mode === 'dark' ? theme.bg : theme.primary);
  if (remember) { try { localStorage.setItem(STORAGE_KEY, theme.id); } catch { /* opțional */ } }
  return theme;
}

export function storedTheme() {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}
