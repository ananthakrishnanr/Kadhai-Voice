import type { ReactNode } from "react";

export interface ComicPanelItem {
  key: string;
  panelNumber: number;
  sceneIndex: number | null; // 0-3 for default passage scenes; null for plain custom panels
  isActive: boolean;
  caption: ReactNode;
}

interface ComicPanelsProps {
  panels: ComicPanelItem[];
  isDefaultPassage: boolean;
}

function MeeraWalksScene() {
  return (
    <svg
      viewBox="0 0 320 200"
      className="block h-full w-full"
      role="img"
      aria-label="Meera walking along a path toward the small mango grove behind her school"
    >
      {/* Sky and sun */}
      <rect width="320" height="200" fill="#DDEBF0" />
      <circle cx="56" cy="42" r="22" fill="#F6DC92" />

      {/* Distant gentle hills */}
      <path d="M0 128 Q85 98 170 124 T320 116 L320 200 L0 200 Z" fill="#C7D7BA" />

      {/* Small school building peeking behind */}
      <g>
        <rect x="24" y="102" width="68" height="36" fill="#F2E4CE" stroke="#46392E" strokeWidth="2" />
        <polygon points="16,104 58,82 100,104" fill="#C9725B" stroke="#46392E" strokeWidth="2" strokeLinejoin="round" />
        <rect x="50" y="116" width="16" height="22" fill="#8D6E52" stroke="#46392E" strokeWidth="1.5" />
        <rect x="31" y="111" width="12" height="10" fill="#BBD6E2" stroke="#46392E" strokeWidth="1.5" />
        <rect x="73" y="111" width="12" height="10" fill="#BBD6E2" stroke="#46392E" strokeWidth="1.5" />
      </g>

      {/* Foreground ground & footpath */}
      <path d="M0 138 Q160 128 320 142 L320 200 L0 200 Z" fill="#AFC49D" />
      <path
        d="M52 200 Q118 164 218 148 Q262 142 320 148 L320 166 Q268 158 228 164 Q158 178 118 200 Z"
        fill="#EAD7B7"
        stroke="#C5AF8B"
        strokeWidth="1.5"
      />

      {/* Small mango grove (right side) */}
      <g>
        <rect x="205" y="108" width="12" height="44" rx="4" fill="#7D5D42" stroke="#46392E" strokeWidth="1.8" />
        <circle cx="195" cy="96" r="24" fill="#648B50" stroke="#46392E" strokeWidth="1.8" />
        <circle cx="222" cy="92" r="26" fill="#739C5C" stroke="#46392E" strokeWidth="1.8" />
        <circle cx="206" cy="76" r="22" fill="#7FA967" stroke="#46392E" strokeWidth="1.8" />
        <rect x="266" y="104" width="13" height="50" rx="4" fill="#7D5D42" stroke="#46392E" strokeWidth="1.8" />
        <circle cx="256" cy="86" r="25" fill="#5D844A" stroke="#46392E" strokeWidth="1.8" />
        <circle cx="286" cy="88" r="26" fill="#6F9858" stroke="#46392E" strokeWidth="1.8" />
        <circle cx="272" cy="68" r="22" fill="#82AC6A" stroke="#46392E" strokeWidth="1.8" />
        {/* Hanging mangoes */}
        <ellipse cx="198" cy="100" rx="4.5" ry="6" fill="#EBB244" stroke="#46392E" strokeWidth="1.2" />
        <ellipse cx="226" cy="96" rx="4.5" ry="6" fill="#EBB244" stroke="#46392E" strokeWidth="1.2" />
        <ellipse cx="268" cy="84" rx="4.5" ry="6" fill="#EBB244" stroke="#46392E" strokeWidth="1.2" />
        <ellipse cx="288" cy="92" rx="4.5" ry="6" fill="#EBB244" stroke="#46392E" strokeWidth="1.2" />
      </g>

      {/* Meera walking toward the grove */}
      <g transform="translate(132, 102)">
        {/* Shadow */}
        <ellipse cx="0" cy="78" rx="18" ry="5" fill="#8AA079" />
        {/* Braid */}
        <path d="M-8 14 Q-18 26 -14 40" fill="none" stroke="#2D231C" strokeWidth="6" strokeLinecap="round" />
        <circle cx="-14" cy="40" r="3.5" fill="#C9594D" />
        {/* Legs walking */}
        <path d="M-5 56 L-12 75" stroke="#C58962" strokeWidth="6" strokeLinecap="round" />
        <path d="M6 56 L14 73" stroke="#C58962" strokeWidth="6" strokeLinecap="round" />
        <ellipse cx="-14" cy="76" rx="5" ry="3" fill="#46392E" />
        <ellipse cx="16" cy="74" rx="5" ry="3" fill="#46392E" />
        {/* Dress / kurta */}
        <path
          d="M-11 26 L11 26 L16 58 L-16 58 Z"
          fill="#D9786C"
          stroke="#46392E"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Arms */}
        <path d="M-10 30 L-19 46" stroke="#C58962" strokeWidth="5" strokeLinecap="round" />
        <path d="M10 30 L21 44" stroke="#C58962" strokeWidth="5" strokeLinecap="round" />
        {/* Head */}
        <circle cx="0" cy="12" r="13" fill="#C98E67" stroke="#46392E" strokeWidth="2" />
        {/* Hair */}
        <path
          d="M-13 11 Q-12 -3 0 -3 Q12 -3 13 11 Q8 4 0 5 Q-8 4 -13 11 Z"
          fill="#2D231C"
        />
        {/* Face */}
        <circle cx="4" cy="12" r="1.6" fill="#2D231C" />
        <path d="M2 18 Q6 21 9 18" fill="none" stroke="#46392E" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function MeeraBasketScene() {
  return (
    <svg
      viewBox="0 0 320 200"
      className="block h-full w-full"
      role="img"
      aria-label="Meera carrying a blue basket in the mango grove with fallen leaves on the ground"
    >
      {/* Warm grove backdrop */}
      <rect width="320" height="200" fill="#E3EFE4" />
      <rect x="0" y="138" width="320" height="62" fill="#B6CB9E" />
      <ellipse cx="160" cy="176" rx="135" ry="26" fill="#E9D7B9" />

      {/* Background mango trunks */}
      <rect x="30" y="0" width="22" height="150" fill="#8C6A4D" stroke="#46392E" strokeWidth="1.8" />
      <rect x="268" y="0" width="24" height="152" fill="#8C6A4D" stroke="#46392E" strokeWidth="1.8" />
      <circle cx="42" cy="12" r="46" fill="#6F9858" stroke="#46392E" strokeWidth="1.8" />
      <circle cx="278" cy="10" r="48" fill="#6F9858" stroke="#46392E" strokeWidth="1.8" />
      <circle cx="96" cy="4" r="34" fill="#80AA68" stroke="#46392E" strokeWidth="1.6" />
      <circle cx="222" cy="2" r="32" fill="#80AA68" stroke="#46392E" strokeWidth="1.6" />

      {/* Fallen leaves on the ground */}
      <g>
        <path d="M58 172 Q70 162 84 169 Q72 180 58 172 Z" fill="#C9943E" stroke="#46392E" strokeWidth="1.3" />
        <path d="M88 184 Q102 175 114 184 Q100 192 88 184 Z" fill="#A6B04E" stroke="#46392E" strokeWidth="1.3" />
        <path d="M214 178 Q228 166 244 174 Q230 186 214 178 Z" fill="#C9943E" stroke="#46392E" strokeWidth="1.3" />
        <path d="M248 164 Q260 156 272 165 Q259 172 248 164 Z" fill="#B87E37" stroke="#46392E" strokeWidth="1.3" />
      </g>

      {/* Meera carrying the blue basket */}
      <g transform="translate(152, 56)">
        <ellipse cx="0" cy="122" rx="28" ry="6" fill="#C7B28E" />
        {/* Hair & braid */}
        <path d="M-12 24 Q-24 44 -18 68" fill="none" stroke="#2D231C" strokeWidth="8" strokeLinecap="round" />
        <circle cx="-18" cy="68" r="4.5" fill="#C9594D" />
        {/* Legs */}
        <path d="M-8 90 L-10 119" stroke="#C58962" strokeWidth="8" strokeLinecap="round" />
        <path d="M8 90 L10 119" stroke="#C58962" strokeWidth="8" strokeLinecap="round" />
        <ellipse cx="-10" cy="121" rx="7" ry="4" fill="#46392E" />
        <ellipse cx="10" cy="121" rx="7" ry="4" fill="#46392E" />
        {/* Kurta */}
        <path
          d="M-16 40 L16 40 L24 92 L-24 92 Z"
          fill="#D9786C"
          stroke="#46392E"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Head */}
        <circle cx="0" cy="18" r="19" fill="#C98E67" stroke="#46392E" strokeWidth="2.2" />
        <path
          d="M-19 16 Q-18 -4 0 -4 Q18 -4 19 16 Q10 6 0 7 Q-10 6 -19 16 Z"
          fill="#2D231C"
        />
        {/* Eyes & smile */}
        <circle cx="-6" cy="19" r="2" fill="#2D231C" />
        <circle cx="6" cy="19" r="2" fill="#2D231C" />
        <path d="M-5 26 Q0 31 5 26" fill="none" stroke="#46392E" strokeWidth="1.8" strokeLinecap="round" />

        {/* Blue basket held in front */}
        <g transform="translate(22, 62)">
          <path
            d="M-18 -2 Q0 -26 18 -2"
            fill="none"
            stroke="#2E6196"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M-24 0 L24 0 L18 28 L-18 28 Z"
            fill="#3B79B3"
            stroke="#46392E"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="-26" y="-4" width="52" height="7" rx="3" fill="#639CD1" stroke="#46392E" strokeWidth="1.8" />
          {/* Simple basket weave lines */}
          <line x1="-20" y1="10" x2="20" y2="10" stroke="#285886" strokeWidth="1.5" />
          <line x1="-18" y1="19" x2="18" y2="19" stroke="#285886" strokeWidth="1.5" />
          <line x1="-10" y1="3" x2="-8" y2="27" stroke="#285886" strokeWidth="1.4" />
          <line x1="0" y1="3" x2="0" y2="27" stroke="#285886" strokeWidth="1.4" />
          <line x1="10" y1="3" x2="8" y2="27" stroke="#285886" strokeWidth="1.4" />
          {/* One small leaf peeking inside */}
          <path d="M-8 -4 Q0 -14 10 -6 Q2 -1 -8 -4 Z" fill="#C9943E" stroke="#46392E" strokeWidth="1.2" />
        </g>

        {/* Arms holding basket */}
        <path d="M-14 48 Q-6 66 4 64" fill="none" stroke="#C58962" strokeWidth="6.5" strokeLinecap="round" />
        <path d="M14 48 Q22 60 32 62" fill="none" stroke="#C58962" strokeWidth="6.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function ParrotBranchScene() {
  return (
    <svg
      viewBox="0 0 320 200"
      className="block h-full w-full"
      role="img"
      aria-label="A tiny green parrot sitting on a low mango branch watching quietly"
    >
      {/* Calm soft sky */}
      <rect width="320" height="200" fill="#DDEEF2" />
      <circle cx="268" cy="40" r="20" fill="#F6DF9A" />

      {/* Leaf clusters along the top corners */}
      <g>
        <path d="M-4 0 Q42 8 64 40 Q24 44 -4 26 Z" fill="#6F9858" stroke="#46392E" strokeWidth="1.6" />
        <path d="M40 0 Q78 2 98 30 Q62 34 40 16 Z" fill="#81AB68" stroke="#46392E" strokeWidth="1.6" />
        <path d="M240 0 Q278 6 324 0 L324 38 Q276 36 240 0 Z" fill="#6F9858" stroke="#46392E" strokeWidth="1.6" />
      </g>

      {/* Low curved mango branch */}
      <path
        d="M0 112 Q95 102 180 120 Q236 132 290 118"
        fill="none"
        stroke="#46392E"
        strokeWidth="22"
        strokeLinecap="round"
      />
      <path
        d="M0 112 Q95 102 180 120 Q236 132 290 118"
        fill="none"
        stroke="#7D5D42"
        strokeWidth="17"
        strokeLinecap="round"
      />

      {/* Leaves and hanging mango on the branch */}
      <g>
        <path d="M62 110 Q42 132 54 156 Q72 138 62 110 Z" fill="#6F9858" stroke="#46392E" strokeWidth="1.6" />
        <path d="M78 112 Q88 138 106 148 Q104 126 78 112 Z" fill="#81AB68" stroke="#46392E" strokeWidth="1.6" />
        <path d="M242 126 Q236 156 254 170 Q268 150 242 126 Z" fill="#6F9858" stroke="#46392E" strokeWidth="1.6" />
        <line x1="224" y1="126" x2="224" y2="140" stroke="#46392E" strokeWidth="2" />
        <ellipse cx="224" cy="154" rx="13" ry="17" fill="#EBB244" stroke="#46392E" strokeWidth="2" />
        <path d="M224 140 Q216 148 220 160" fill="none" stroke="#F6D57A" strokeWidth="2.5" strokeLinecap="round" />
      </g>

      {/* Tiny green parrot perched on the low branch */}
      <g transform="translate(160, 86)">
        {/* Long tail feather hanging below branch */}
        <path
          d="M6 22 Q16 54 22 76 Q10 66 2 30 Z"
          fill="#4A9B47"
          stroke="#46392E"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Body */}
        <ellipse cx="0" cy="12" rx="17" ry="22" transform="rotate(-12)" fill="#52A44D" stroke="#46392E" strokeWidth="2" />
        {/* Wing */}
        <path
          d="M-3 2 Q16 4 14 26 Q2 24 -3 10 Z"
          fill="#76C267"
          stroke="#46392E"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Head */}
        <circle cx="-11" cy="-12" r="13" fill="#52A44D" stroke="#46392E" strokeWidth="2" />
        {/* Red curved beak */}
        <path
          d="M-23 -15 Q-34 -13 -31 -2 Q-25 -6 -21 -8 Z"
          fill="#CF4E3B"
          stroke="#46392E"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        {/* Calm eye watching downward */}
        <circle cx="-15" cy="-13" r="3.4" fill="#FFFFFF" stroke="#46392E" strokeWidth="1.2" />
        <circle cx="-16" cy="-12" r="1.8" fill="#231D18" />
        {/* Tiny feet gripping the branch */}
        <path d="M-8 31 L-8 37 M-3 31 L-3 37 M4 32 L4 38" stroke="#C88B59" strokeWidth="2.8" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function MeeraLeavesScene() {
  return (
    <svg
      viewBox="0 0 320 200"
      className="block h-full w-full"
      role="img"
      aria-label="Meera smiling at the green parrot while holding three dry leaves beside her blue basket"
    >
      {/* Warm sunlit afternoon sky */}
      <rect width="320" height="200" fill="#F2E8D2" />
      {/* Gentle school bell hint in upper left */}
      <g transform="translate(46, 38)">
        <path
          d="M-11 6 Q-11 -10 0 -10 Q11 -10 11 6 L14 10 L-14 10 Z"
          fill="#D9A648"
          stroke="#46392E"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle cx="0" cy="12" r="2.6" fill="#46392E" />
        <path d="M18 -4 Q22 2 18 8" fill="none" stroke="#B78532" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M-18 -4 Q-22 2 -18 8" fill="none" stroke="#B78532" strokeWidth="1.8" strokeLinecap="round" />
      </g>

      {/* Ground */}
      <path d="M0 144 Q160 132 320 148 L320 200 L0 200 Z" fill="#AFC49D" />
      <ellipse cx="132" cy="176" rx="108" ry="20" fill="#E8D6B7" />

      {/* Low branch on upper right with parrot */}
      <path d="M320 58 Q266 64 218 76" fill="none" stroke="#46392E" strokeWidth="12" strokeLinecap="round" />
      <path d="M320 58 Q266 64 218 76" fill="none" stroke="#7D5D42" strokeWidth="8.5" strokeLinecap="round" />
      <g transform="translate(246, 52) scale(0.72)">
        <path d="M4 18 Q12 42 16 58 Q8 50 1 24 Z" fill="#4A9B47" stroke="#46392E" strokeWidth="2" />
        <ellipse cx="0" cy="10" rx="14" ry="18" transform="rotate(-12)" fill="#52A44D" stroke="#46392E" strokeWidth="2" />
        <circle cx="-9" cy="-10" r="11" fill="#52A44D" stroke="#46392E" strokeWidth="2" />
        <path d="M-19 -13 Q-28 -11 -26 -2 Q-20 -5 -17 -7 Z" fill="#CF4E3B" stroke="#46392E" strokeWidth="1.8" />
        <circle cx="-12" cy="-10" r="2.6" fill="#FFFFFF" />
        <circle cx="-13" cy="-9" r="1.4" fill="#231D18" />
      </g>

      {/* Blue basket on the ground beside Meera */}
      <g transform="translate(194, 152)">
        <ellipse cx="0" cy="24" rx="22" ry="5" fill="#C4AF8C" />
        <path d="M-16 0 Q0 -20 16 0" fill="none" stroke="#2E6196" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M-20 0 L20 0 L15 23 L-15 23 Z" fill="#3B79B3" stroke="#46392E" strokeWidth="1.8" strokeLinejoin="round" />
        <rect x="-22" y="-3" width="44" height="6" rx="2.5" fill="#639CD1" stroke="#46392E" strokeWidth="1.6" />
        <line x1="-16" y1="9" x2="16" y2="9" stroke="#285886" strokeWidth="1.4" />
        <line x1="-14" y1="16" x2="14" y2="16" stroke="#285886" strokeWidth="1.4" />
      </g>

      {/* Meera smiling warmly up at the parrot, holding three dry leaves */}
      <g transform="translate(116, 74)">
        <ellipse cx="0" cy="100" rx="24" ry="5" fill="#C4AF8C" />
        <path d="M-11 22 Q-22 38 -18 56" fill="none" stroke="#2D231C" strokeWidth="7" strokeLinecap="round" />
        <circle cx="-18" cy="56" r="4" fill="#C9594D" />
        {/* Legs */}
        <path d="M-7 76 L-9 98" stroke="#C58962" strokeWidth="7" strokeLinecap="round" />
        <path d="M7 76 L9 98" stroke="#C58962" strokeWidth="7" strokeLinecap="round" />
        <ellipse cx="-9" cy="100" rx="6" ry="3.5" fill="#46392E" />
        <ellipse cx="9" cy="100" rx="6" ry="3.5" fill="#46392E" />
        {/* Kurta */}
        <path
          d="M-14 36 L14 36 L22 78 L-22 78 Z"
          fill="#D9786C"
          stroke="#46392E"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Head tilted slightly up with a warm smile */}
        <circle cx="0" cy="16" r="16" fill="#C98E67" stroke="#46392E" strokeWidth="2" />
        <path
          d="M-16 14 Q-15 -3 0 -3 Q15 -3 16 14 Q8 5 0 6 Q-8 5 -16 14 Z"
          fill="#2D231C"
        />
        <circle cx="2" cy="15" r="1.8" fill="#2D231C" />
        <circle cx="10" cy="14" r="1.8" fill="#2D231C" />
        <path d="M1 21 Q6 26 11 21" fill="none" stroke="#46392E" strokeWidth="1.8" strokeLinecap="round" />

        {/* Arms holding three dry leaves */}
        <path d="M-13 44 L-26 60" stroke="#C58962" strokeWidth="6" strokeLinecap="round" />
        <path d="M13 44 L30 56" stroke="#C58962" strokeWidth="6" strokeLinecap="round" />

        {/* Three distinct dry leaves */}
        <g transform="translate(36, 52)">
          <path d="M-6 2 Q-14 -12 -2 -20 Q6 -8 -6 2 Z" fill="#C99142" stroke="#46392E" strokeWidth="1.5" />
          <path d="M-2 4 Q6 -12 18 -14 Q14 2 -2 4 Z" fill="#B87A35" stroke="#46392E" strokeWidth="1.5" />
          <path d="M0 6 Q14 -2 24 6 Q12 16 0 6 Z" fill="#D4A554" stroke="#46392E" strokeWidth="1.5" />
        </g>
      </g>
    </svg>
  );
}

const DEFAULT_SCENES = [
  MeeraWalksScene,
  MeeraBasketScene,
  ParrotBranchScene,
  MeeraLeavesScene,
] as const;

export function ComicPanels({ panels, isDefaultPassage }: ComicPanelsProps) {
  if (panels.length === 0) {
    return (
      <p className="text-base text-ink-muted">
        Open the custom text editor to add English sentences to read aloud.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      {panels.map((panel) => {
        const Scene =
          isDefaultPassage && panel.sceneIndex !== null
            ? DEFAULT_SCENES[panel.sceneIndex] ?? null
            : null;

        return (
          <article
            key={panel.key}
            aria-current={panel.isActive ? "true" : undefined}
            className={`flex flex-col overflow-hidden rounded-xl border-2 transition-all duration-150 ${
              panel.isActive
                ? "border-sage bg-ivory ring-2 ring-sage/40 shadow-md"
                : "border-ink/25 bg-ivory"
            }`}
          >
            {Scene && (
              <div className="relative aspect-[8/5] w-full overflow-hidden border-b-2 border-ink/20 bg-paper">
                <Scene />
                <span
                  aria-hidden="true"
                  className={`absolute left-2.5 top-2.5 inline-flex h-6 min-w-[24px] items-center justify-center rounded-md border px-1.5 font-mono text-xs font-semibold tabular-nums ${
                    panel.isActive
                      ? "border-sage bg-sage text-ivory"
                      : "border-ink/25 bg-ivory/95 text-ink"
                  }`}
                >
                  {panel.panelNumber}
                </span>
              </div>
            )}

            <div
              className={`flex flex-1 flex-col justify-center break-words px-4 py-4 text-ink sm:px-5 ${
                panel.isActive ? "bg-sage-soft/35" : "bg-ivory"
              }`}
            >
              {!Scene && (
                <span
                  aria-hidden="true"
                  className={`mb-2 inline-flex h-6 w-fit min-w-[24px] items-center justify-center rounded-md border px-1.5 font-mono text-xs font-semibold tabular-nums ${
                    panel.isActive
                      ? "border-sage bg-sage text-ivory"
                      : "border-ink/20 bg-paper text-ink-muted"
                  }`}
                >
                  {panel.panelNumber}
                </span>
              )}
              <p className="font-normal normal-case">{panel.caption}</p>
            </div>
          </article>
        );
      })}
    </div>
  );
}
