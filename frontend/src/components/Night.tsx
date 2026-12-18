/** Original illustration of a winter night on the farm. */
export function Night() {
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  return (
    <svg
      className="night"
      viewBox="0 0 1000 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#10274d" />
          <stop offset=".52" stopColor="#345d89" />
          <stop offset=".76" stopColor="#afc9db" />
          <stop offset="1" stopColor="#385e81" />
        </linearGradient>
        <radialGradient id="light">
          <stop stopColor="#fffde4" stopOpacity=".85" />
          <stop offset=".42" stopColor="#fffde4" stopOpacity=".18" />
          <stop offset="1" stopColor="#f8ffe8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ground" x2=".1" y2="1">
          <stop stopColor="#92b2ca" />
          <stop offset="1" stopColor="#325276" />
        </linearGradient>
        <linearGradient id="shade">
          <stop stopColor="#0b213f" />
          <stop offset=".32" stopColor="#0d2444" stopOpacity=".98" />
          <stop offset=".65" stopColor="#143052" stopOpacity="0" />
        </linearGradient>
        <g id="tree">
          <path d="M0 0l-5 17 2-1-7 18 4-2-9 20 5-1-10 20 17-4v13h6V67l17 4-10-20 5 1-9-20 4 2-7-18 2 1Z" />
        </g>
        <path id="star" d="M0-5L.9-.9 5 0 .9.9 0 5-.9.9-5 0-.9-.9Z" />
        <g id="window">
          <rect width="15" height="19" fill="#ffdc8b" />
          <path d="M7 0v19M0 9h15" stroke="#754024" strokeWidth="1.5" />
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0h1000v320H0z" />
      <circle cx="791" cy="85" r="143" fill="url(#light)" />
      <circle cx="791" cy="85" r="35" fill="#fffde4" />
      <g fill="#fff">
        {range(105).map((i) => (
          <circle
            key={i}
            cx={320 + ((i * 137.53) % 680)}
            cy={5 + ((i * i * 19 + 27 * i) % 158)}
            r={0.4 + (i % 4) * 0.22}
            opacity={0.4 + (i % 6) * 0.1}
          />
        ))}
        {range(12).map((i) => (
          <use
            key={i}
            href="#star"
            x={410 + i * 49}
            y={12 + ((i * i * 17) % 136)}
          />
        ))}
      </g>
      <g opacity=".27" fill="#d3eafa">
        <path d="M488 121q41-7 70-6t35 3l54 3zM811 113l81-4q25-13 55 1l53 3zM650 137q52-14 86-4l84 4Z" />
      </g>
      <path
        fill="#6389aa"
        d="M340 202l139-64 56 35 59-26 45 19 46-20 41 12 31-12 44 24 60-38 58 26 81-57v151H340z"
      />
      <path
        fill="#395f85"
        d="M365 202l151-36 59 20 82-27 79 39 74-26 81 11 109-53v124H365z"
      />
      <g fill="#284968">
        {range(92).map((i) => (
          <use
            key={i}
            href="#tree"
            transform={
              "translate(" +
              (380 + 7 * i) +
              " " +
              (182 + Math.sin(i * 0.3) * 8 - (i % 7) * 3) +
              ") scale(" +
              (0.45 + (i % 4) * 0.04) +
              ")"
            }
          />
        ))}
      </g>
      <path
        fill="#b1cce0"
        d="M300 209Q515 180 717 215Q867 188 1000 211V320H300Z"
      />
      <path
        fill="#688daf"
        d="M365 227Q510 187 797 226Q883 186 1000 201V300H365Z"
      />
      <g fill="#122f50">
        {[
          [620, 136, 0.94],
          [650, 120, 1.14],
          [674, 156, 0.76],
          [855, 140, 1],
          [895, 102, 1.45],
          [942, 64, 1.98],
          [990, 123, 1.25],
          [531, 128, 1.35],
          [568, 169, 0.8],
        ].map(([x, y, s]) => (
          <use
            key={x}
            href="#tree"
            transform={"translate(" + x + " " + y + ") scale(" + s + ")"}
          />
        ))}
      </g>
      <g transform="translate(698 155)">
        <path fill="#112744" d="M31 9h75l30 33v31H0V38Z" />
        <path fill="#895341" d="M0 38L35 9l32 29v35H0Z" />
        <path d="M96 8v-18h10v30" fill="#1c3047" />
        <path
          d="M98-14q-20-10 0-20t-5-21"
          stroke="#dfeff8"
          strokeWidth="5"
          fill="none"
          opacity=".35"
        />
        <path d="M-9 42L33 3h75l36 37-77-2-35-29-36 36Z" fill="#ddecf7" />
        <path d="M33 8l37 31h73" stroke="#7197b2" strokeWidth="4" fill="none" />
        <path fill="#322e39" d="M40 46h16v28H40z" />
        <use href="#window" x="11" y="45" />
        <use href="#window" x="81" y="46" />
        <use href="#window" x="109" y="46" />
        <circle cx="19" cy="55" r="34" fill="url(#light)" opacity=".4" />
      </g>
      <path
        fill="url(#ground)"
        d="M250 229Q510 205 715 228Q887 211 1000 218V320H250Z"
      />
      <path d="M450 250Q770 205 1000 242Q759 218 450 257Z" fill="#d3e7ed" />
      {range(17).map((i) => (
        <path
          key={i}
          d={
            "M" +
            (601 + i * 16) +
            " 234 Q" +
            (710 + (i - 7) * 37) +
            " 247 " +
            (685 + (i - 7) * 99) +
            " 330h-60 Q" +
            (710 + (i - 7) * 38) +
            " 251 " +
            (601 + i * 16) +
            " 234"
          }
          fill="#183959"
          opacity=".86"
        />
      ))}
      <path d="M1000 228Q869 242 791 320h209Z" fill="#102c47" />
      <path d="M1000 220Q869 235 775 320h18Q875 246 1000 229Z" fill="#aac9d8" />
      <g fill="#0a2039">
        {range(10).map((i) => (
          <g
            key={i}
            transform={
              "translate(" + (827 + i * 23) + " " + (267 - 6 * i) + ")"
            }
          >
            <rect width="4" height="31" />
            <path d="M0 6l25-6v3L0 9zm0 10l25-6v3L0 19z" />
          </g>
        ))}
      </g>
      <path fill="url(#shade)" d="M0 0h1000v320H0z" />
    </svg>
  );
}
