/** Decorative, scalable campus engraving. No external assets on the sign-in page. */
export function Campus() {
  const bays = Array.from({ length: 12 }, (_, i) => i * 47 - 10);
  return (
    <svg className="campus" aria-hidden="true" viewBox="0 0 540 350" fill="none" stroke="currentColor" strokeWidth="1.05" strokeLinejoin="round">
      <defs>
        <g id="window">
          <path d="M0 28V10Q0 4 6 0Q12 4 12 10V28ZM6 28V10M0 15H12M0 10Q6 4 12 10M-2 30H14" />
        </g>
        <g id="bay">
          <use href="#window" /><use href="#window" x="16" />
          <use href="#window" y="51" /><use href="#window" x="16" y="51" />
          <path d="M-8 85V-16L-5-20L-2-16V85M-8 34H-2M-8 39H-2M-8 5H-2" />
        </g>
        <g id="tree">
          <path d="M13 125L16 58M16 90L-6 66M16 106L39 80M16 78L29 60M16 67L3 49M16 94L3 78" />
          <path d="M-5 82C-23 84-32 70-25 58Q-41 42-25 32Q-27 16-10 15Q-2-6 11 2Q21-9 33 7Q54 6 50 26Q69 33 57 48Q69 71 48 73Q47 88 29 84M-18 62Q-27 52-16 44M24 13Q37 9 40 23M-9 32Q-10 23 3 19M41 60Q54 56 48 43" />
        </g>
        <g id="spire">
          <path fill="#711831" d="M0 130V32L-2 29V26H0L6 0L12 26H14V29L12 32V130Z" />
          <path d="M1 26H12M0 32H12M0 70H12M0 74H12M6 35V68M6 77V127M6 0V-7M3-4H9" />
        </g>
        <g id="gable">
          <path fill="#751832" d="M0 100V0L-47 54V128H47V54L0 0Z" />
          <path d="M-50 54L0-5L50 54M-50 61L0 3L50 61M-42 50H42M-45 98H45M-45 102H45" />
          <circle cy="33" r="10"/><circle cy="33" r="6"/><path d="M-10 33H10M0 23V43M-7 26L7 40M-7 40L7 26" />
          <use href="#window" x="-30" y="60"/><use href="#window" x="-14" y="60"/><use href="#window" x="2" y="60"/><use href="#window" x="18" y="60"/>
        </g>
      </defs>
      <circle cx="368" cy="163" r="115" stroke="none" fill="#ffc1a2" opacity=".092" />
      <g opacity=".5">
        <path d="M47 110H177M93 102H152M76 117H108M368 95H529M417 87H492M390 102H446M16 169H110M42 161H90M330 140H438M359 133H389" />
        <path d="M119 66q6-1 10 5q5-8 12-6M154 52q5-1 7 3q4-6 9-5M399 42q5-1 10 5q5-7 13-5" strokeWidth="1.7" />
      </g>
      <g opacity=".68">
        <path fill="#711831" d="M-5 215L25 177H515L545 215V322H-5Z" />
        <path d="M0 216H540M0 221H540M0 267H540M0 272H540M0 317H540M0 323H540M17 185H523M9 195H531" />
        {bays.map(x => <use key={x} href="#bay" x={x} y="230" />)}
        <use href="#gable" x="121" y="154"/><use href="#gable" x="419" y="154"/>
        <path fill="#70152f" d="M209 321V113H331V321M212 115L270 42L328 115Z" />
        <path d="M224 103L270 52L316 103M242 103L270 52L298 103M270 52V29M260 38H280" />
        <path fill="#751832" d="M213 111V93H228V101H240V93H253V101H265V93H277V101H289V93H302V101H314V93H327V111Z" />
        <path d="M210 115H330M210 120H330M210 174H330M210 179H330M210 210H330M210 215H330M210 258H330M210 263H330" />
        <use href="#spire" x="204" y="41"/><use href="#spire" x="324" y="41"/>
        {[230,250,270,290,310].map(x => <g key={x}>
          <use href="#window" transform={`translate(${x-6} 129) scale(1 1.25)`}/>
          <use href="#window" x={x-6} y="222"/>
        </g>)}
        <path d="M205 171H215V318H205ZM325 171H335V318H325ZM210 177V317M330 177V317M234 193H251M289 193H306" />
        <circle cx="270" cy="194.5" r="12"/><path d="M270 185V195L277 199" />
        <path d="M241 321V303Q241 280 270 269Q299 280 299 303V321M247 321V303Q247 284 270 275Q293 284 293 303V321ZM270 275V321M247 300H293M237 325H303M232 329H308M226 333H314" />
        <use href="#window" x="222" y="278"/><use href="#window" x="306" y="278"/>
      </g>
      <g fill="#68152e">
        <use href="#tree" transform="translate(13 134) scale(1.62)" />
        <use href="#tree" transform="translate(80 232) scale(.79)" />
        <use href="#tree" transform="translate(157 209) scale(.96)" />
        <use href="#tree" transform="translate(369 227) scale(.8)" />
        <use href="#tree" transform="translate(480 152) scale(1.47)" />
      </g>
      <path d="M0 329H210M330 329H540M41 336H148M398 336H481M212 349L246 333M328 349L294 333" />
    </svg>
  );
}
