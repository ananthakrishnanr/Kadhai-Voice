import { ArrowRight } from "lucide-react";

export type ComicBeatId =
  | "passage_intro"
  | "passage_done"
  | "ran_intro"
  | "ran_done"
  | "spelling_intro"
  | "spelling_done";

/*
 * Spoiler-free comic theme: "The Courtyard Firefly Trail"
 * Companions: Riya (sage tunic & ochre scarf), Kavi (ochre tunic & moss satchel),
 * and Golu (tiny clay courtyard owl).
 * Palette uses strictly warm parchment, oat, sage, moss, clay, ochre, and stone-brown —
 * no red, blue, pure black, or pure white, and zero depictions of passage events or spelling words.
 */

function CourtyardGateIntroArt() {
  return (
    <svg
      viewBox="0 0 480 210"
      className="block h-full w-full"
      role="img"
      aria-label="Riya, Kavi, and Golu the clay owl arriving at a quiet stone courtyard gate at dusk"
    >
      <rect width="480" height="210" fill="#EAE2D2" />
      <circle cx="384" cy="48" r="24" fill="#E6C987" />
      <path d="M0 144 Q140 120 290 138 T480 128 L480 210 L0 210 Z" fill="#C8D3BE" />
      <path d="M0 158 Q240 142 480 160 L480 210 L0 210 Z" fill="#B4C3A8" />
      {/* Warm footpath */}
      <path d="M180 210 Q232 178 242 152 L272 152 Q284 180 330 210 Z" fill="#E7D8BF" />

      {/* Courtyard archway */}
      <g>
        <rect x="200" y="72" width="110" height="84" rx="4" fill="#D8C9B2" stroke="#534A40" strokeWidth="2.2" />
        <path
          d="M222 156 L222 110 Q255 82 288 110 L288 156 Z"
          fill="#EDE4D5"
          stroke="#534A40"
          strokeWidth="2.2"
        />
        <rect x="192" y="64" width="126" height="12" rx="4" fill="#B99A7A" stroke="#534A40" strokeWidth="2" />
        {/* Wooden lantern post with unlit lantern */}
        <rect x="336" y="96" width="8" height="68" rx="3" fill="#8C735B" stroke="#534A40" strokeWidth="1.8" />
        <rect x="328" y="80" width="24" height="18" rx="4" fill="#DFCEB3" stroke="#534A40" strokeWidth="1.8" />
        <polygon points="324,82 340,70 356,82" fill="#A98564" stroke="#534A40" strokeWidth="1.8" strokeLinejoin="round" />
      </g>

      {/* Golu the tiny clay owl perched on the archway */}
      <g transform="translate(255, 51)">
        <ellipse cx="0" cy="4" rx="11" ry="12" fill="#BA8660" stroke="#534A40" strokeWidth="1.8" />
        <ellipse cx="0" cy="7" rx="6.5" ry="7" fill="#DEC09C" />
        <polygon points="-9,-6 -5,-12 -2,-5" fill="#BA8660" stroke="#534A40" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="9,-6 5,-12 2,-5" fill="#BA8660" stroke="#534A40" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="-4" cy="0" r="2.8" fill="#EFE8DA" stroke="#534A40" strokeWidth="1.2" />
        <circle cx="4" cy="0" r="2.8" fill="#EFE8DA" stroke="#534A40" strokeWidth="1.2" />
        <circle cx="-4" cy="0" r="1.2" fill="#4B433A" />
        <circle cx="4" cy="0" r="1.2" fill="#4B433A" />
        <polygon points="-2,3 2,3 0,6.5" fill="#C99A49" />
      </g>

      {/* Riya (sage tunic & ochre scarf) */}
      <g transform="translate(136, 108)">
        <ellipse cx="0" cy="74" rx="18" ry="5" fill="#9DA98E" />
        <path d="M-8 14 Q-16 28 -14 44" fill="none" stroke="#4D4237" strokeWidth="6" strokeLinecap="round" />
        <path d="M-5 54 L-7 72 M5 54 L7 72" stroke="#BC8863" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M-12 26 L12 26 L17 56 L-17 56 Z" fill="#63876A" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <path d="M-10 26 Q0 34 10 26" fill="none" stroke="#D2A24F" strokeWidth="5" strokeLinecap="round" />
        <path d="M12 31 L26 24" stroke="#BC8863" strokeWidth="5" strokeLinecap="round" />
        <path d="M-12 31 L-20 45" stroke="#BC8863" strokeWidth="5" strokeLinecap="round" />
        <circle cx="0" cy="12" r="13" fill="#C9946F" stroke="#534A40" strokeWidth="2" />
        <path d="M-13 10 Q-12 -3 0 -3 Q12 -3 13 10 Q7 4 0 5 Q-7 4 -13 10 Z" fill="#4D4237" />
        <circle cx="-4" cy="12" r="1.5" fill="#4B433A" />
        <circle cx="4" cy="12" r="1.5" fill="#4B433A" />
        <path d="M-3 18 Q0 21 3 18" fill="none" stroke="#534A40" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Kavi (ochre tunic & moss satchel) */}
      <g transform="translate(182, 114)">
        <ellipse cx="0" cy="68" rx="16" ry="4.5" fill="#9DA98E" />
        <path d="M-4 49 L-6 66 M5 49 L7 66" stroke="#B78460" strokeWidth="5" strokeLinecap="round" />
        <path d="M-11 25 L11 25 L15 51 L-15 51 Z" fill="#CDA050" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <line x1="-9" y1="25" x2="10" y2="47" stroke="#6B7E62" strokeWidth="3.5" />
        <rect x="6" y="42" width="11" height="10" rx="2" fill="#7D9171" stroke="#534A40" strokeWidth="1.5" />
        <path d="M-10 29 L-19 42 M10 29 L19 41" stroke="#B78460" strokeWidth="4.8" strokeLinecap="round" />
        <circle cx="0" cy="12" r="12" fill="#C48F6B" stroke="#534A40" strokeWidth="2" />
        <path d="M-12 10 Q-11 -2 0 -2 Q11 -2 12 10 Q7 3 0 4 Q-7 3 -12 10 Z" fill="#4F443A" />
        <circle cx="-3.5" cy="12" r="1.4" fill="#4B433A" />
        <circle cx="3.5" cy="12" r="1.4" fill="#4B433A" />
        <path d="M-3 17 Q0 20 3 17" fill="none" stroke="#534A40" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function CourtyardGateDoneArt() {
  return (
    <svg
      viewBox="0 0 480 210"
      className="block h-full w-full"
      role="img"
      aria-label="The first courtyard lantern glowing warmly as Riya, Kavi, and Golu smile together"
    >
      <rect width="480" height="210" fill="#E6DFCF" />
      {/* Warm lantern glow halo */}
      <circle cx="240" cy="96" r="72" fill="#F0DFB3" />
      <circle cx="240" cy="96" r="44" fill="#F3E6C3" />
      <path d="M0 156 Q240 138 480 156 L480 210 L0 210 Z" fill="#B5C5A9" />

      {/* Lit lantern hanging gently in center */}
      <line x1="240" y1="0" x2="240" y2="62" stroke="#6E6254" strokeWidth="2.5" />
      <polygon points="218,72 240,54 262,72" fill="#A98564" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
      <rect x="224" y="72" width="32" height="34" rx="5" fill="#F3D687" stroke="#534A40" strokeWidth="2.2" />
      <rect x="219" y="106" width="42" height="7" rx="3" fill="#A98564" stroke="#534A40" strokeWidth="1.8" />
      <ellipse cx="240" cy="90" rx="7" ry="10" fill="#E8B956" />

      {/* Soft firefly specks */}
      <circle cx="136" cy="70" r="3.5" fill="#DFBE6C" />
      <circle cx="348" cy="64" r="4" fill="#DFBE6C" />
      <circle cx="316" cy="122" r="3" fill="#DFBE6C" />
      <circle cx="164" cy="118" r="3" fill="#DFBE6C" />

      {/* Golu celebrating beside lantern */}
      <g transform="translate(302, 134)">
        <ellipse cx="0" cy="30" rx="16" ry="4" fill="#9AA98C" />
        <ellipse cx="0" cy="14" rx="14" ry="15" fill="#BA8660" stroke="#534A40" strokeWidth="2" />
        <ellipse cx="0" cy="18" rx="8.5" ry="9" fill="#DEC09C" />
        <polygon points="-11,2 -6,-6 -3,3" fill="#BA8660" stroke="#534A40" strokeWidth="1.6" strokeLinejoin="round" />
        <polygon points="11,2 6,-6 3,3" fill="#BA8660" stroke="#534A40" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M-7 10 Q-4 7 -2 10 M2 10 Q4 7 7 10" fill="none" stroke="#4B433A" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points="-2.5,13 2.5,13 0,17" fill="#C99A49" />
      </g>

      {/* Riya & Kavi looking happily up */}
      <g transform="translate(174, 114)">
        <ellipse cx="0" cy="68" rx="17" ry="4.5" fill="#9AA98C" />
        <path d="M-11 26 L11 26 L16 54 L-16 54 Z" fill="#63876A" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <path d="M-9 26 Q0 33 9 26" fill="none" stroke="#D2A24F" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M-4 54 L-5 67 M4 54 L5 67" stroke="#BC8863" strokeWidth="5" strokeLinecap="round" />
        <path d="M-11 30 L-22 22 M11 30 L21 20" stroke="#BC8863" strokeWidth="4.8" strokeLinecap="round" />
        <circle cx="0" cy="12" r="12.5" fill="#C9946F" stroke="#534A40" strokeWidth="2" />
        <path d="M-12.5 10 Q-11 -2 0 -2 Q11 -2 12.5 10 Q7 4 0 5 Q-7 4 -12.5 10 Z" fill="#4D4237" />
        <circle cx="-3.5" cy="12" r="1.4" fill="#4B433A" />
        <circle cx="3.5" cy="12" r="1.4" fill="#4B433A" />
        <path d="M-3.5 17 Q0 21 3.5 17" fill="none" stroke="#534A40" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function SteppingStonesIntroArt() {
  return (
    <svg
      viewBox="0 0 480 210"
      className="block h-full w-full"
      role="img"
      aria-label="A calm garden path with warm stone stepping ovals leading across a meadow"
    >
      {/* Strictly neutral parchment, sage, oat, ochre, and clay tones — no red, blue, black, or white */}
      <rect width="480" height="210" fill="#ECE4D5" />
      <path d="M0 124 Q130 100 260 118 T480 108 L480 210 L0 210 Z" fill="#C9D4BF" />
      <path d="M0 144 Q240 130 480 148 L480 210 L0 210 Z" fill="#B5C5A9" />

      {/* Warm neutral stepping ovals across the garden */}
      <ellipse cx="120" cy="176" rx="28" ry="9" fill="#DDD1BC" stroke="#8C7F6D" strokeWidth="1.8" />
      <ellipse cx="192" cy="166" rx="26" ry="8.5" fill="#E3D7C3" stroke="#8C7F6D" strokeWidth="1.8" />
      <ellipse cx="264" cy="178" rx="27" ry="9" fill="#DDD1BC" stroke="#8C7F6D" strokeWidth="1.8" />
      <ellipse cx="336" cy="164" rx="25" ry="8" fill="#E3D7C3" stroke="#8C7F6D" strokeWidth="1.8" />
      <ellipse cx="402" cy="174" rx="24" ry="8" fill="#DDD1BC" stroke="#8C7F6D" strokeWidth="1.8" />

      {/* Soft rounded shrubs */}
      <circle cx="48" cy="138" r="28" fill="#7D9876" stroke="#5B6E56" strokeWidth="1.8" />
      <circle cx="80" cy="146" r="20" fill="#92AA89" stroke="#5B6E56" strokeWidth="1.8" />
      <circle cx="436" cy="136" r="30" fill="#7D9876" stroke="#5B6E56" strokeWidth="1.8" />

      {/* Kavi ready at the start of the path */}
      <g transform="translate(88, 92)">
        <ellipse cx="0" cy="72" rx="16" ry="4.5" fill="#9DA98E" />
        <path d="M-4 52 L-6 70 M5 52 L7 70" stroke="#B78460" strokeWidth="5" strokeLinecap="round" />
        <path d="M-11 26 L11 26 L15 53 L-15 53 Z" fill="#CDA050" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <path d="M11 31 L24 38" stroke="#B78460" strokeWidth="4.8" strokeLinecap="round" />
        <path d="M-11 31 L-19 44" stroke="#B78460" strokeWidth="4.8" strokeLinecap="round" />
        <circle cx="0" cy="12" r="12.5" fill="#C48F6B" stroke="#534A40" strokeWidth="2" />
        <path d="M-12.5 10 Q-11 -2 0 -2 Q11 -2 12.5 10 Q7 3 0 4 Q-7 3 -12.5 10 Z" fill="#4F443A" />
        <circle cx="4" cy="12" r="1.4" fill="#4B433A" />
        <path d="M1 17 Q4 20 7 17" fill="none" stroke="#534A40" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Golu cheering on a low stone */}
      <g transform="translate(264, 108)">
        <ellipse cx="0" cy="14" rx="12" ry="13" fill="#BA8660" stroke="#534A40" strokeWidth="1.8" />
        <ellipse cx="0" cy="17" rx="7" ry="8" fill="#DEC09C" />
        <polygon points="-9,4 -5,-4 -2,5" fill="#BA8660" stroke="#534A40" strokeWidth="1.4" strokeLinejoin="round" />
        <polygon points="9,4 5,-4 2,5" fill="#BA8660" stroke="#534A40" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="-4" cy="11" r="2.6" fill="#EFE8DA" stroke="#534A40" strokeWidth="1.1" />
        <circle cx="4" cy="11" r="2.6" fill="#EFE8DA" stroke="#534A40" strokeWidth="1.1" />
        <circle cx="-4" cy="11" r="1.1" fill="#4B433A" />
        <circle cx="4" cy="11" r="1.1" fill="#4B433A" />
        <polygon points="-2,14 2,14 0,17" fill="#C99A49" />
      </g>
    </svg>
  );
}

function SteppingStonesDoneArt() {
  return (
    <svg
      viewBox="0 0 480 210"
      className="block h-full w-full"
      role="img"
      aria-label="Riya and Kavi at the far end of the stepping-stone path beneath two glowing garden lanterns"
    >
      <rect width="480" height="210" fill="#E8E1D1" />
      <circle cx="152" cy="82" r="46" fill="#F0DFB3" />
      <circle cx="328" cy="82" r="46" fill="#F0DFB3" />
      <path d="M0 150 Q240 132 480 150 L480 210 L0 210 Z" fill="#B5C5A9" />
      <ellipse cx="180" cy="182" rx="28" ry="8.5" fill="#DDD1BC" stroke="#8C7F6D" strokeWidth="1.6" />
      <ellipse cx="298" cy="182" rx="28" ry="8.5" fill="#DDD1BC" stroke="#8C7F6D" strokeWidth="1.6" />

      {/* Two glowing lanterns */}
      <g>
        <line x1="152" y1="0" x2="152" y2="62" stroke="#6E6254" strokeWidth="2" />
        <rect x="139" y="64" width="26" height="28" rx="4" fill="#F3D687" stroke="#534A40" strokeWidth="2" />
        <line x1="328" y1="0" x2="328" y2="62" stroke="#6E6254" strokeWidth="2" />
        <rect x="315" y="64" width="26" height="28" rx="4" fill="#F3D687" stroke="#534A40" strokeWidth="2" />
      </g>

      {/* Riya and Kavi waving */}
      <g transform="translate(214, 108)">
        <path d="M-11 26 L11 26 L15 54 L-15 54 Z" fill="#63876A" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <path d="M-9 26 Q0 33 9 26" fill="none" stroke="#D2A24F" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M-4 54 L-5 69 M4 54 L5 69" stroke="#BC8863" strokeWidth="5" strokeLinecap="round" />
        <path d="M-11 30 L-22 18 M11 30 L19 42" stroke="#BC8863" strokeWidth="4.8" strokeLinecap="round" />
        <circle cx="0" cy="12" r="12.5" fill="#C9946F" stroke="#534A40" strokeWidth="2" />
        <path d="M-12.5 10 Q-11 -2 0 -2 Q11 -2 12.5 10 Q7 4 0 5 Q-7 4 -12.5 10 Z" fill="#4D4237" />
        <circle cx="-3.5" cy="12" r="1.4" fill="#4B433A" />
        <circle cx="3.5" cy="12" r="1.4" fill="#4B433A" />
        <path d="M-3.5 17 Q0 21 3.5 17" fill="none" stroke="#534A40" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <g transform="translate(268, 114)">
        <path d="M-10 25 L10 25 L14 50 L-14 50 Z" fill="#CDA050" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <path d="M-4 50 L-5 64 M4 50 L5 64" stroke="#B78460" strokeWidth="4.8" strokeLinecap="round" />
        <path d="M10 28 L21 17 M-10 28 L-18 40" stroke="#B78460" strokeWidth="4.5" strokeLinecap="round" />
        <circle cx="0" cy="12" r="11.5" fill="#C48F6B" stroke="#534A40" strokeWidth="2" />
        <path d="M-11.5 10 Q-10 -2 0 -2 Q10 -2 11.5 10 Q6 3 0 4 Q-6 3 -11.5 10 Z" fill="#4F443A" />
        <circle cx="-3" cy="12" r="1.3" fill="#4B433A" />
        <circle cx="3" cy="12" r="1.3" fill="#4B433A" />
        <path d="M-3 16.5 Q0 19.5 3 16.5" fill="none" stroke="#534A40" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function FireflyNotebookIntroArt() {
  return (
    <svg
      viewBox="0 0 480 210"
      className="block h-full w-full"
      role="img"
      aria-label="An open blank parchment notebook resting on a wooden bench beside a warm garden lantern and three glowing fireflies"
    >
      {/* Zero depictions of any spelling word — just a blank notebook & warm lantern */}
      <rect width="480" height="210" fill="#E8E0CF" />
      <circle cx="240" cy="112" r="96" fill="#F0E3C2" opacity="0.7" />
      {/* Bench top */}
      <rect x="30" y="138" width="420" height="22" rx="6" fill="#A98564" stroke="#534A40" strokeWidth="2" />
      <rect x="58" y="160" width="22" height="50" fill="#8C6C50" stroke="#534A40" strokeWidth="2" />
      <rect x="400" y="160" width="22" height="50" fill="#8C6C50" stroke="#534A40" strokeWidth="2" />

      {/* Open BLANK notebook */}
      <g transform="translate(222, 118)">
        <path
          d="M-66 -10 Q-34 -22 0 -10 L0 32 Q-34 20 -66 32 Z"
          fill="#EFE8DA"
          stroke="#534A40"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M66 -10 Q34 -22 0 -10 L0 32 Q34 20 66 32 Z"
          fill="#F4EEE1"
          stroke="#534A40"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Faint blank horizontal writing lines only */}
        <line x1="-54" y1="2" x2="-12" y2="2" stroke="#D5CAB5" strokeWidth="1.5" />
        <line x1="-54" y1="12" x2="-12" y2="12" stroke="#D5CAB5" strokeWidth="1.5" />
        <line x1="12" y1="2" x2="54" y2="2" stroke="#D5CAB5" strokeWidth="1.5" />
        <line x1="12" y1="12" x2="54" y2="12" stroke="#D5CAB5" strokeWidth="1.5" />
      </g>

      {/* Resting pencil */}
      <g transform="translate(314, 130) rotate(-14)">
        <rect x="-22" y="-4" width="40" height="8" rx="1.5" fill="#D2A24F" stroke="#534A40" strokeWidth="1.5" />
        <polygon points="18,-4 28,0 18,4" fill="#E3CEAB" stroke="#534A40" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="24,-1.5 28,0 24,1.5" fill="#534A40" />
      </g>

      {/* Calm firefly glows */}
      <circle cx="116" cy="64" r="5" fill="#E6C367" />
      <circle cx="116" cy="64" r="11" fill="#F0DFB3" opacity="0.55" />
      <circle cx="358" cy="52" r="4.5" fill="#E6C367" />
      <circle cx="358" cy="52" r="10" fill="#F0DFB3" opacity="0.55" />
      <circle cx="294" cy="78" r="3.5" fill="#E6C367" />
    </svg>
  );
}

function FireflyNotebookDoneArt() {
  return (
    <svg
      viewBox="0 0 480 210"
      className="block h-full w-full"
      role="img"
      aria-label="Riya, Kavi, and Golu closing the firefly notebook together surrounded by gentle golden fireflies"
    >
      <rect width="480" height="210" fill="#E2DAC8" />
      <circle cx="240" cy="94" r="98" fill="#EFE0B7" opacity="0.65" />
      <path d="M0 154 Q240 138 480 154 L480 210 L0 210 Z" fill="#AEBF9F" />

      {/* Gentle golden fireflies across the evening garden */}
      {[
        [92, 54, 4.5],
        [152, 38, 3.5],
        [208, 62, 4],
        [278, 44, 4.5],
        [334, 68, 3.5],
        [388, 48, 4],
        [118, 102, 3],
        [366, 104, 3.5],
      ].map(([cx, cy, r], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r={r * 2.2} fill="#F3E5BC" opacity="0.5" />
          <circle cx={cx} cy={cy} r={r} fill="#DFB859" />
        </g>
      ))}

      {/* Riya */}
      <g transform="translate(182, 104)">
        <ellipse cx="0" cy="72" rx="17" ry="4.5" fill="#95A587" />
        <path d="M-11 26 L11 26 L16 56 L-16 56 Z" fill="#63876A" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <path d="M-9 26 Q0 33 9 26" fill="none" stroke="#D2A24F" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M-4 56 L-5 71 M4 56 L5 71" stroke="#BC8863" strokeWidth="5" strokeLinecap="round" />
        <path d="M-11 30 L-22 20 M11 30 L21 40" stroke="#BC8863" strokeWidth="4.8" strokeLinecap="round" />
        <circle cx="0" cy="12" r="12.5" fill="#C9946F" stroke="#534A40" strokeWidth="2" />
        <path d="M-12.5 10 Q-11 -2 0 -2 Q11 -2 12.5 10 Q7 4 0 5 Q-7 4 -12.5 10 Z" fill="#4D4237" />
        <circle cx="-3.5" cy="12" r="1.4" fill="#4B433A" />
        <circle cx="3.5" cy="12" r="1.4" fill="#4B433A" />
        <path d="M-4 17 Q0 21.5 4 17" fill="none" stroke="#534A40" strokeWidth="1.6" strokeLinecap="round" />
      </g>

      {/* Kavi holding closed notebook */}
      <g transform="translate(244, 108)">
        <ellipse cx="0" cy="68" rx="16" ry="4.5" fill="#95A587" />
        <path d="M-10 25 L10 25 L14 52 L-14 52 Z" fill="#CDA050" stroke="#534A40" strokeWidth="2" strokeLinejoin="round" />
        <path d="M-4 52 L-5 66 M4 52 L5 66" stroke="#B78460" strokeWidth="4.8" strokeLinecap="round" />
        <rect x="-12" y="34" width="24" height="17" rx="3" fill="#63876A" stroke="#534A40" strokeWidth="1.8" />
        <circle cx="0" cy="42.5" r="2.5" fill="#E6C367" />
        <circle cx="0" cy="12" r="12" fill="#C48F6B" stroke="#534A40" strokeWidth="2" />
        <path d="M-12 10 Q-11 -2 0 -2 Q11 -2 12 10 Q7 3 0 4 Q-7 3 -12 10 Z" fill="#4F443A" />
        <circle cx="-3.5" cy="12" r="1.4" fill="#4B433A" />
        <circle cx="3.5" cy="12" r="1.4" fill="#4B433A" />
        <path d="M-3.5 16.5 Q0 20.5 3.5 16.5" fill="none" stroke="#534A40" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Golu perched happily beside them */}
      <g transform="translate(302, 134)">
        <ellipse cx="0" cy="30" rx="15" ry="4" fill="#95A587" />
        <ellipse cx="0" cy="14" rx="13.5" ry="14.5" fill="#BA8660" stroke="#534A40" strokeWidth="1.9" />
        <ellipse cx="0" cy="18" rx="8" ry="8.5" fill="#DEC09C" />
        <polygon points="-10,2 -6,-6 -3,3" fill="#BA8660" stroke="#534A40" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="10,2 6,-6 3,3" fill="#BA8660" stroke="#534A40" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M-6.5 10 Q-4 7 -2 10 M2 10 Q4 7 6.5 10" fill="none" stroke="#4B433A" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points="-2,13 2,13 0,17" fill="#C99A49" />
      </g>
    </svg>
  );
}

const BEAT_ART: Record<ComicBeatId, () => React.JSX.Element> = {
  passage_intro: CourtyardGateIntroArt,
  passage_done: CourtyardGateDoneArt,
  ran_intro: SteppingStonesIntroArt,
  ran_done: SteppingStonesDoneArt,
  spelling_intro: FireflyNotebookIntroArt,
  spelling_done: FireflyNotebookDoneArt,
};

interface ScreeningComicBeatProps {
  beat: ComicBeatId;
  chapterLabel: string;
  title: string;
  speech: string;
  helperNote?: string;
  actionLabel: string;
  onAction: () => void;
}

export function ScreeningComicBeat({
  beat,
  chapterLabel,
  title,
  speech,
  helperNote,
  actionLabel,
  onAction,
}: ScreeningComicBeatProps) {
  const Art = BEAT_ART[beat];
  return (
    <div className="comic-beat-enter mx-auto max-w-2xl">
      <article className="overflow-hidden rounded-2xl border-2 border-sage-border bg-ivory shadow-sm">
        <div className="relative aspect-[16/7] w-full overflow-hidden border-b-2 border-border-warm bg-paper">
          <Art />
          <span className="absolute left-3 top-3 rounded-md border border-border-warm bg-paper/95 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
            {chapterLabel}
          </span>
        </div>

        <div className="space-y-4 p-6 sm:p-7">
          <div>
            <h2 className="text-2xl font-semibold text-ink">{title}</h2>
            <div className="mt-3 rounded-xl border border-sage-border bg-sage-soft/55 px-4 py-3 text-base leading-relaxed text-ink">
              &ldquo;{speech}&rdquo;
            </div>
            {helperNote && (
              <p className="mt-2.5 text-sm text-ink-muted">{helperNote}</p>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onAction}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-sage px-6 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover"
            >
              {actionLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}

interface ComicQuestProgressProps {
  childNickname: string;
  dateFormatted: string;
  stepIndex: number;
}

const QUEST_CHAPTERS = [
  { num: 1, title: "Courtyard Gate" },
  { num: 2, title: "Stepping Stones" },
  { num: 3, title: "Firefly Notebook" },
] as const;

export function ComicQuestProgress({
  childNickname,
  dateFormatted,
  stepIndex,
}: ComicQuestProgressProps) {
  return (
    <div className="mx-auto max-w-3xl space-y-3 rounded-xl border border-border-warm bg-paper px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>
          Firefly Trail · Reader:{" "}
          <span className="font-semibold text-ink">{childNickname}</span>
        </span>
        <span className="font-mono tabular-nums">{dateFormatted}</span>
      </div>

      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {QUEST_CHAPTERS.map((chapter, idx) => {
          const isCurrent = idx === stepIndex;
          const isDone = idx < stepIndex;
          return (
            <li
              key={chapter.num}
              className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                isCurrent
                  ? "border-sage bg-sage-soft font-semibold text-ink"
                  : isDone
                    ? "border-sage-border bg-oat/80 font-medium text-ink"
                    : "border-border-warm bg-oat/40 text-ink-muted"
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                  isCurrent
                    ? "bg-sage text-paper"
                    : isDone
                      ? "bg-warn-border text-ink"
                      : "bg-oat text-ink-muted"
                }`}
              >
                {chapter.num}
              </span>
              <span className="truncate">
                {chapter.title}
                {isDone ? " (done)" : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
