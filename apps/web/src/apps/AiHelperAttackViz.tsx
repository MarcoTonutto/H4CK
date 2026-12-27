import type { HackType } from "@h4ck/shared";
import { HackJobViz } from "./HackJobViz";
import styles from "./AiHelperAttackViz.module.css";

function SpyScene() {
  return (
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <g className={styles.spyRadar}>
        <circle cx="65" cy="75" r="48" />
        <circle cx="65" cy="75" r="30" />
        <circle cx="65" cy="75" r="12" />
        <path d="M17 75h96M65 27v96" />
      </g>
      <g className={styles.radarSweep}>
        <path
          d="M65 75 L65 27 A48 48 0 0 1 107 51 Z"
          fill="#67d8ef"
          fillOpacity="0.28"
        />
        <path d="M65 75V27" stroke="#8ce9f7" strokeWidth="2" />
      </g>
      <circle className={styles.spyDot} cx="88" cy="55" r="4" fill="#8ce9f7" />
      <g className={styles.eye}>
        <path
          d="M128 75 Q190 20 252 75 Q190 130 128 75Z"
          fill="#102b38"
          stroke="#8ce9f7"
          strokeWidth="3"
        />
        <g className={styles.pupil}>
          <circle
            cx="190"
            cy="75"
            r="21"
            fill="#2a7890"
            stroke="#8ce9f7"
            strokeWidth="2"
          />
          <circle cx="190" cy="75" r="10" fill="#07151d" />
          <circle cx="194" cy="70" r="3.5" fill="#e4fbff" />
        </g>
      </g>
      <g stroke="#8ce9f7" strokeWidth="2" fill="none">
        <path d="M265 45v-12h12M298 33h10v12M265 105v12h12M298 117h10v-12" />
        <circle cx="287" cy="62" r="9" />
        <path d="M273 98v-8c0-16 28-16 28 0v8" />
      </g>
      <path
        className={styles.spyScan}
        d="M265 42h43"
        stroke="#d5faff"
        strokeWidth="2"
      />
    </svg>
  );
}

function Gear({ teeth = 8, radius = 30 }: { teeth?: number; radius?: number }) {
  const points: string[] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const angle = (i / (teeth * 4)) * Math.PI * 2;
    const r = i % 4 === 1 || i % 4 === 2 ? radius : radius - 7;
    points.push(
      `${(Math.cos(angle) * r).toFixed(2)},${(Math.sin(angle) * r).toFixed(2)}`,
    );
  }
  return (
    <>
      <polygon
        points={points.join(" ")}
        fill="#49251d"
        stroke="#ff9b70"
        strokeWidth="2"
      />
      <circle
        r={radius * 0.35}
        fill="#211310"
        stroke="#ff9b70"
        strokeWidth="2"
      />
    </>
  );
}

function SabotageScene() {
  return (
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <path d="M18 132h284" stroke="#805044" strokeWidth="2" />
      <g className={styles.factory}>
        <path
          d="M35 130V65l35-22v22l35-22v22l35-22V30h22v100Z"
          fill="#321d19"
          stroke="#ffad8b"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M49 82h18v18H49zm32 0h18v18H81zm32 0h18v18h-18zM77 130v-18h25v18"
          fill="#ff9b70"
          fillOpacity=".35"
          stroke="#ffad8b"
          strokeWidth="2"
        />
        <path
          className={styles.crack}
          d="M105 45l-12 20 15 12-16 18 12 12-8 23"
          fill="none"
          stroke="#ffe0a3"
          strokeWidth="3"
        />
      </g>
      <g transform="translate(207 88)">
        <g className={styles.gear}>
          <Gear />
        </g>
      </g>
      <g transform="translate(261 57)">
        <g className={styles.gearReverse}>
          <Gear teeth={7} radius={23} />
        </g>
      </g>
      <path
        className={styles.bolt}
        d="M174 12l-22 39h18l-14 34 39-48h-21l16-25z"
        fill="#ffd36b"
        stroke="#fff0bd"
        strokeWidth="1.5"
      />
      <g
        className={styles.sparks}
        stroke="#ffd36b"
        strokeWidth="3"
        strokeLinecap="round"
      >
        <path d="M218 24l7-10M285 105l13 5M270 124l5 10M183 124l-8 7M244 20l-2-9" />
      </g>
    </svg>
  );
}

function CounterScene() {
  return (
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <g fill="none" stroke="#6ee0b0" strokeWidth="2">
        <circle cx="160" cy="75" r="65" opacity=".25" />
        <circle className={styles.shieldRing} cx="160" cy="75" r="54" />
      </g>
      <g className={styles.incomingLeft}>
        <path
          d="M25 75h65m-14-12 14 12-14 12"
          fill="none"
          stroke="#ff8c80"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g className={styles.incomingRight}>
        <path
          d="M295 75h-65m14-12-14 12 14 12"
          fill="none"
          stroke="#ff8c80"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g className={styles.deflectLeft}>
        <path
          d="M105 43 67 20m1 14-1-14 15 1"
          fill="none"
          stroke="#a5f5d4"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <g className={styles.deflectRight}>
        <path
          d="M215 108l38 23m-1-14 1 14-15-1"
          fill="none"
          stroke="#a5f5d4"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <path
        d="M160 27l39 16v31c0 25-18 40-39 50-21-10-39-25-39-50V43z"
        fill="#153d32"
        stroke="#8df0c5"
        strokeWidth="3"
      />
      <path
        d="M142 75l13 13 25-28"
        fill="none"
        stroke="#d4ffed"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BlockScene() {
  return (
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <g fill="#292039" stroke="#d7b5ff" strokeWidth="2">
        <rect x="20" y="43" width="65" height="47" rx="5" />
        <path d="M52 90v20m-20 0h40" fill="none" />
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x="237" y={20 + i * 39} width="62" height="31" rx="4" />
            <path d="M247 35h20" />
            <circle
              cx="286"
              cy={35 + i * 39}
              r="3"
              fill="#ff9bc5"
              stroke="none"
            />
          </g>
        ))}
      </g>
      <g fill="none" stroke="#8e739f" strokeWidth="2" strokeDasharray="5 5">
        <path d="M85 66h45M190 66h22V35h25M190 66h47M190 66h22v48h25" />
      </g>
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          className={styles.blockedPacket}
          x="88"
          y="61"
          width="12"
          height="10"
          rx="2"
          fill="#d7b5ff"
          style={{ animationDelay: `${i * -0.7}s` }}
        />
      ))}
      <g className={styles.barrier}>
        <rect
          x="137"
          y="15"
          width="48"
          height="120"
          rx="5"
          fill="#48243d"
          stroke="#ff9bc5"
          strokeWidth="2.5"
        />
        <path
          d="M140 32l42-14M140 55l42-14M140 120l42-14"
          stroke="#b65b8b"
          strokeWidth="4"
        />
        <rect x="146" y="70" width="30" height="27" rx="4" fill="#ff9bc5" />
        <path
          d="M152 70v-9a9 9 0 0 1 18 0v9"
          fill="none"
          stroke="#ffd4e7"
          strokeWidth="4"
        />
        <circle cx="161" cy="82" r="3.5" fill="#48243d" />
      </g>
    </svg>
  );
}

function ElectionScene() {
  return (
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <path
        d="M77 20v65"
        fill="none"
        stroke="#77718e"
        strokeWidth="2"
        strokeDasharray="4 5"
      />
      <path
        className={styles.ballotRoute}
        d="M160 20v25c0 25 78 10 78 42"
        fill="none"
        stroke="#f2a6e8"
        strokeWidth="2.5"
        strokeDasharray="6 5"
      />
      <g className={styles.ballotStraight}>
        <rect x="63" y="12" width="28" height="34" rx="2" fill="#f3efe6" />
        <path
          d="M69 28l5 5 10-12"
          fill="none"
          stroke="#51466b"
          strokeWidth="2.5"
        />
      </g>
      <g className={styles.ballotDiverted}>
        <rect x="146" y="12" width="28" height="34" rx="2" fill="#f6c4ef" />
        <path
          d="M152 29l6 5 11-12"
          fill="none"
          stroke="#71356e"
          strokeWidth="2.5"
        />
      </g>
      <g className={styles.ballotSecond}>
        <rect x="146" y="12" width="28" height="34" rx="2" fill="#f6c4ef" />
        <path
          d="M152 29l6 5 11-12"
          fill="none"
          stroke="#71356e"
          strokeWidth="2.5"
        />
      </g>
      {[77, 238].map((x, i) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <rect
            x="-48"
            y="85"
            width="96"
            height="51"
            rx="5"
            fill={i ? "#452344" : "#29263d"}
            stroke={i ? "#f2a6e8" : "#b8b0d8"}
            strokeWidth="2.5"
          />
          <rect
            x="-52"
            y="80"
            width="104"
            height="13"
            rx="3"
            fill={i ? "#68345f" : "#3c3655"}
            stroke={i ? "#f2a6e8" : "#b8b0d8"}
            strokeWidth="2"
          />
          <path
            d="M-20 86h40"
            stroke="#111016"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M-12 114l8 8 17-17"
            fill="none"
            stroke={i ? "#f6c4ef" : "#b8b0d8"}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      ))}
      <path
        d="M183 30h40m-9-8 9 8-9 8"
        fill="none"
        stroke="#f2a6e8"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HiddenPortScene() {
  return (
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <path d="M18 134h284" stroke="#4d5f91" strokeWidth="2" />
      <rect
        x="108"
        y="18"
        width="108"
        height="116"
        rx="3"
        fill="#1b2545"
        stroke="#91a8ff"
        strokeWidth="2.5"
      />
      <path
        d="M108 40h108M108 62h108M108 84h108M108 106h108M108 128h108M135 18v22M189 18v22M124 40v22M200 40v22M124 84v22M200 84v22M124 106v22M200 106v22"
        fill="none"
        stroke="#52659e"
        strokeWidth="1.5"
      />
      <path
        className={styles.hiddenOutline}
        d="M133 134V65a29 29 0 0 1 58 0v69"
        fill="#080d20"
        stroke="#b5c5ff"
        strokeWidth="2"
        strokeDasharray="5 4"
      />
      <path
        className={styles.hiddenLight}
        d="M137 132V65a25 25 0 0 1 50 0v67Z"
        fill="#344c9c"
      />
      <path
        d="M137 132l17-37h16l17 37M137 65l17 30h16l17-30M154 95v37M170 95v37"
        fill="none"
        stroke="#b5c5ff"
        strokeOpacity=".55"
        strokeWidth="1.5"
      />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          className={styles.hiddenPacket}
          d="M158 108l5-5 5 5-5 5Z"
          fill="#e1e7ff"
          style={{ animationDelay: `${i * -0.55}s` }}
        />
      ))}
      <g className={styles.hiddenDoor}>
        <path
          d="M133 134V65a29 29 0 0 1 58 0v69Z"
          fill="#26335f"
          stroke="#91a8ff"
          strokeWidth="2.5"
        />
        <path d="M145 76v44m17-60v60" stroke="#52659e" strokeWidth="1.5" />
        <circle cx="181" cy="99" r="3.5" fill="#e1e7ff" />
      </g>
      <g className={styles.hiddenKey}>
        <circle
          cx="35"
          cy="91"
          r="13"
          fill="#1b2545"
          stroke="#b5c5ff"
          strokeWidth="3"
        />
        <path
          d="M48 91h42m-12 0v12m-11-12v8"
          fill="none"
          stroke="#b5c5ff"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        className={styles.hiddenRoute}
        d="M216 76h31"
        fill="none"
        stroke="#b5c5ff"
        strokeWidth="2.5"
        strokeDasharray="5 4"
      />
      <g fill="#1b2545" stroke="#91a8ff" strokeWidth="2">
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x="247" y={43 + i * 29} width="55" height="25" rx="4" />
            <path d="M256 55h16" />
            <circle
              className={styles.hiddenSignal}
              cx="290"
              cy={55 + i * 29}
              r="3"
              fill="#dce3ff"
              stroke="none"
            />
          </g>
        ))}
      </g>
    </svg>
  );
}

export function AiHelperAttackViz({ hackType }: { hackType: HackType }) {
  if (
    hackType === "steal_data" ||
    hackType === "scam" ||
    hackType === "disinfo"
  ) {
    return (
      <div className={styles.reused} data-helper-animation={hackType}>
        <HackJobViz hackType={hackType} expanded />
      </div>
    );
  }

  let scene;
  switch (hackType) {
    case "spy":
      scene = <SpyScene />;
      break;
    case "sabotage":
      scene = <SabotageScene />;
      break;
    case "counter_hack":
      scene = <CounterScene />;
      break;
    case "block_services":
      scene = <BlockScene />;
      break;
    case "electoral_interference":
      scene = <ElectionScene />;
      break;
    case "hidden_port":
      scene = <HiddenPortScene />;
      break;
    default:
      return null;
  }
  return (
    <div
      className={`${styles.scene} ${styles[hackType]}`}
      data-helper-animation={hackType}
    >
      {scene}
    </div>
  );
}
