// Opening names for the Chronicle: the longest listed move sequence that starts the game wins.
import { BOOK_LINES } from './chess.js';

const LINES = `
e4|King's Pawn Opening
e4 e5|Open Game
e4 e5 Nf3|King's Knight Opening
e4 e5 Nf3 Nc6|King's Knight Opening: Normal Variation
e4 e5 Nf3 Nc6 Bb5|Ruy Lopez
e4 e5 Nf3 Nc6 Bb5 a6|Ruy Lopez: Morphy Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O|Ruy Lopez: Closed
e4 e5 Nf3 Nc6 Bb5 a6 Bxc6|Ruy Lopez: Exchange Variation
e4 e5 Nf3 Nc6 Bb5 Nf6|Ruy Lopez: Berlin Defense
e4 e5 Nf3 Nc6 Bc4|Italian Game
e4 e5 Nf3 Nc6 Bc4 Bc5|Italian Game: Giuoco Piano
e4 e5 Nf3 Nc6 Bc4 Bc5 b4|Evans Gambit
e4 e5 Nf3 Nc6 Bc4 Bc5 c3|Italian Game: Classical
e4 e5 Nf3 Nc6 Bc4 Nf6|Two Knights Defense
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5|Two Knights Defense: Knight Attack
e4 e5 Nf3 Nc6 d4|Scotch Game
e4 e5 Nf3 Nc6 d4 exd4 Bc4|Scotch Gambit
e4 e5 Nf3 Nc6 Nc3|Three Knights Game
e4 e5 Nf3 Nc6 Nc3 Nf6|Four Knights Game
e4 e5 Nf3 Nc6 c3|Ponziani Opening
e4 e5 Nf3 Nf6|Petrov's Defense
e4 e5 Nf3 d6|Philidor Defense
e4 e5 Nf3 f5|Latvian Gambit
e4 e5 Nf3 d5|Elephant Gambit
e4 e5 f4|King's Gambit
e4 e5 f4 exf4|King's Gambit Accepted
e4 e5 f4 Bc5|King's Gambit Declined: Classical
e4 e5 Nc3|Vienna Game
e4 e5 Bc4|Bishop's Opening
e4 e5 d4 exd4 c3|Danish Gambit
e4 e5 d4|Center Game
e4 e5 Qh5|Wayward Queen Attack
e4 c5|Sicilian Defense
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6|Sicilian: Najdorf
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6|Sicilian: Dragon
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6|Sicilian: Classical
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6|Sicilian: Scheveningen
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5|Sicilian: Sveshnikov
e4 c5 Nf3 e6|Sicilian: French Variation
e4 c5 Nf3 Nc6 Bb5|Sicilian: Rossolimo
e4 c5 Nc3|Sicilian: Closed
e4 c5 c3|Sicilian: Alapin
e4 c5 d4 cxd4 c3|Smith-Morra Gambit
e4 c5 f4|Sicilian: Grand Prix Attack
e4 e6|French Defense
e4 e6 d4 d5 e5|French: Advance
e4 e6 d4 d5 exd5|French: Exchange
e4 e6 d4 d5 Nc3|French: Paulsen
e4 e6 d4 d5 Nc3 Bb4|French: Winawer
e4 e6 d4 d5 Nc3 Nf6|French: Classical
e4 e6 d4 d5 Nd2|French: Tarrasch
e4 c6|Caro-Kann Defense
e4 c6 d4 d5 e5|Caro-Kann: Advance
e4 c6 d4 d5 exd5 cxd5|Caro-Kann: Exchange
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5|Caro-Kann: Classical
e4 d5|Scandinavian Defense
e4 d5 exd5 Qxd5|Scandinavian: Main Line
e4 d5 exd5 Nf6|Scandinavian: Modern
e4 d6|Pirc Defense
e4 d6 d4 Nf6 Nc3 g6|Pirc Defense: Main Line
e4 g6|Modern Defense
e4 Nf6|Alekhine's Defense
e4 Nc6|Nimzowitsch Defense
e4 b6|Owen's Defense
d4|Queen's Pawn Opening
d4 d5|Closed Game
d4 d5 c4|Queen's Gambit
d4 d5 c4 dxc4|Queen's Gambit Accepted
d4 d5 c4 e6|Queen's Gambit Declined
d4 d5 c4 c6|Slav Defense
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6|Semi-Slav Defense
d4 d5 c4 e5|Albin Countergambit
d4 d5 c4 Nc6|Chigorin Defense
d4 d5 Bf4|London System
d4 d5 Nf3 Nf6 Bf4|London System
d4 Nf6 Nf3 e6 Bf4|London System
d4 d5 e3|Colle System
d4 d5 Nf3|Queen's Pawn Game: Zukertort
d4 Nf6|Indian Defense
d4 Nf6 Bf4|London System
d4 Nf6 Bg5|Trompowsky Attack
d4 Nf6 c4|Indian Defense: Normal
d4 Nf6 c4 e6|Indian Defense: East Indian
d4 Nf6 c4 e6 Nc3 Bb4|Nimzo-Indian Defense
d4 Nf6 c4 e6 Nf3 b6|Queen's Indian Defense
d4 Nf6 c4 e6 g3|Catalan Opening
d4 Nf6 c4 g6|King's Indian Defense
d4 Nf6 c4 g6 Nc3 d5|Grünfeld Defense
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6|King's Indian: Main Line
d4 Nf6 c4 c5|Benoni Defense
d4 Nf6 c4 c5 d5 b5|Benko Gambit
d4 Nf6 c4 e5|Budapest Gambit
d4 f5|Dutch Defense
d4 e6|Horwitz Defense
d4 g6|Modern Defense
c4|English Opening
c4 e5|English: Reversed Sicilian
c4 c5|English: Symmetrical
c4 Nf6|English: Anglo-Indian
Nf3|Réti Opening
Nf3 d5 c4|Réti Opening: Main Line
Nf3 Nf6|Réti: King's Indian Attack Setup
g3|Hungarian Opening
b3|Nimzo-Larsen Attack
f4|Bird's Opening
f4 e5|From's Gambit
e3|Van't Kruijs Opening
d3|Mieses Opening
Nc3|Van Geet Opening
b4|Polish Opening
g4|Grob Opening
a3|Anderssen's Opening
h4|Kádas Opening
`.trim().split('\n').map((l) => {
  const [seq, name] = l.split('|');
  return { moves: seq.split(' '), name };
});

const clean = (san) => san.replace(/[+#?!]/g, '');

const THEORY = BOOK_LINES.map(([, ...moves]) => moves.map(clean));

// True when every move so far follows one of the listed opening lines or the AI's opening book
export function isBookLine(sans) {
  if (!sans.length) return false;
  const played = sans.map(clean);
  return THEORY.some((l) => l.length >= played.length && played.every((m, i) => m === l[i])) || LINES.some((o) => o.moves.length >= played.length && played.every((m, i) => m === o.moves[i]));
}

// One line on the idea behind the main openings, keyed by the family name (the part before ":")
const NOTES = {
  "King's Pawn Opening": 'White takes the centre with e4 and opens lines for the queen and bishop.',
  'Open Game': 'Both sides claim the centre with a pawn. Quick development and early fights follow.',
  "King's Knight Opening": 'White develops with tempo, attacking the e5 pawn.',
  'Ruy Lopez': 'The bishop pressures the knight that guards e5. A slow, rich fight for the centre.',
  'Italian Game': 'The bishop aims at f7, the weakest square near the Dragon Lord.',
  'Evans Gambit': 'White gives a pawn to win time for a fast centre and an attack on f7.',
  'Two Knights Defense': 'Black counterattacks e4 at once instead of guarding. Sharp play follows.',
  'Scotch Game': 'White opens the centre at once with d4 and frees the pieces.',
  'Scotch Gambit': 'White gives the d-pawn for quick development and pressure on f7.',
  'Three Knights Game': 'Calm development: both sides bring knights out before choosing a plan.',
  'Four Knights Game': 'Symmetrical and solid. Every knight is out before the fight starts.',
  'Ponziani Opening': 'White prepares d4 with c3 to build a big pawn centre.',
  "Petrov's Defense": 'Black copies White and counterattacks e4. Solid and hard to break.',
  'Philidor Defense': 'Black guards e5 with a pawn. Compact, but a little passive.',
  'Latvian Gambit': 'A risky counter-gambit: Black throws in f5 to grab the initiative.',
  'Elephant Gambit': 'Black strikes back with d5 at once, giving a pawn for activity.',
  "King's Gambit": 'White offers the f-pawn to open the f-file and attack early.',
  "King's Gambit Accepted": 'Black takes the pawn. White must attack fast to prove the sacrifice.',
  "King's Gambit Declined": 'Black refuses the pawn and develops instead.',
  'Vienna Game': 'White brings the knight out first and keeps f4 in reserve.',
  "Bishop's Opening": 'The bishop eyes f7 before the knights come out.',
  'Center Game': 'White opens the centre early and recaptures with the queen.',
  'Danish Gambit': 'White gives up to two pawns for open lines and fast bishops.',
  'Sicilian Defense': 'Black fights for d4 from the side. Unbalanced and full of counterplay.',
  'Sicilian': 'Black fights for d4 from the side. Unbalanced and full of counterplay.',
  'Smith-Morra Gambit': 'White gives a pawn against the Sicilian for fast development and open files.',
  'French Defense': 'Black builds a solid pawn chain and strikes back with d5.',
  'French': 'Black builds a solid pawn chain and strikes back with d5.',
  'Caro-Kann Defense': 'Black prepares d5 with c6, keeping the light-squared bishop free.',
  'Caro-Kann': 'Black prepares d5 with c6, keeping the light-squared bishop free.',
  'Scandinavian Defense': 'Black hits e4 with d5 at once and often recaptures with the queen.',
  'Scandinavian': 'Black hits e4 with d5 at once and often recaptures with the queen.',
  "Alekhine's Defense": 'Black invites the pawns forward, then attacks them as targets.',
  'Pirc Defense': 'Black lets White build a centre, then attacks it from the flanks.',
  'Modern Defense': 'Black fianchettoes the bishop and lets White take the centre for now.',
  "Owen's Defense": 'Black fianchettoes the queen-side bishop to aim at e4.',
  'Nimzowitsch Defense': 'Black answers e4 with a knight and invites unusual positions.',
  "Queen's Pawn Opening": 'White takes the centre with d4, a pawn the queen already guards.',
  "Queen's Pawn Game": 'White takes the centre with d4, a pawn the queen already guards.',
  'Closed Game': 'Both sides start with the d-pawn. Slower, more strategic play.',
  "Queen's Gambit": 'White offers the c-pawn to pull Black away from the centre.',
  "Queen's Gambit Accepted": 'Black takes the pawn and gives White the centre for now.',
  "Queen's Gambit Declined": 'Black keeps the d5 pawn firm and develops calmly.',
  'Slav Defense': 'Black guards d5 with c6 and keeps the light bishop free.',
  'Semi-Slav Defense': 'A sturdy pawn triangle on c6, d5 and e6, ready to strike back.',
  'Indian Defense': 'Black answers d4 with the knight and keeps the pawn choices open.',
  "King's Indian Defense": 'Black lets White build a big centre, then attacks it on the king side.',
  "King's Indian": 'Black lets White build a big centre, then attacks it on the king side.',
  'Nimzo-Indian Defense': 'The bishop pins the knight on c3 to fight for e4.',
  "Queen's Indian Defense": 'Black fianchettoes the bishop to control e4 from afar.',
  'Grünfeld Defense': 'Black lets White build a centre, then attacks it with pieces and pawns.',
  'Benoni Defense': 'Black gives up the centre for a queen-side pawn majority and active pieces.',
  'Benko Gambit': 'Black gives a queen-side pawn for long open files.',
  'Budapest Gambit': 'Black gives a pawn early to harass White with quick pieces.',
  'Albin Countergambit': 'Black answers the Queen\'s Gambit with a sharp pawn counter-strike.',
  'Chigorin Defense': 'Black develops a knight in front of the c-pawn and fights with pieces.',
  'Dutch Defense': 'Black grabs e4 from the side with f5 and aims at the king side.',
  'Catalan Opening': 'White fianchettoes the bishop to press on the long diagonal.',
  'London System': 'A sturdy setup: d4, bishop to f4, and a solid pawn triangle.',
  'Colle System': 'A quiet setup aiming for a later e4 break.',
  'Trompowsky Attack': 'The bishop pins or trades the knight early, before Black settles.',
  'English Opening': 'White fights for d5 from the side with the c-pawn.',
  'English': 'White fights for d5 from the side with the c-pawn.',
  'Réti Opening': 'White controls the centre from a distance with knight and fianchetto.',
  'Réti': 'White controls the centre from a distance with knight and fianchetto.',
  "Bird's Opening": 'White grabs e5 from the side with f4.',
  "From's Gambit": 'Black answers the Bird with a sharp pawn sacrifice.',
  'Nimzo-Larsen Attack': 'White fianchettoes the queen-side bishop first.',
  'Polish Opening': 'An offbeat pawn thrust on the queen side.',
  'Grob Opening': 'An offbeat, risky pawn thrust on the king side.',
  'Wayward Queen Attack': 'The queen comes out early to threaten f7. Easy to meet if you are careful.',
};
export function openingNote(name) {
  if (!name) return '';
  const fam = name.split(':')[0].trim();
  return NOTES[fam] || '';
}

// Name of the opening the game is in, or null when the first move isn't listed
export function openingName(sans) {
  const played = sans.map(clean);
  let best = null;
  for (const o of LINES) {
    if (o.moves.length > played.length || (best && o.moves.length <= best.moves.length)) continue;
    if (o.moves.every((m, i) => m === played[i])) best = o;
  }
  return best ? best.name : null;
}
