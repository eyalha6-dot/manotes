/** The character, large and faint, drifting slowly behind everything (hair sways on its own layer). */
export function BgArt() {
  const base = import.meta.env.BASE_URL
  return (
    <div className="bg-art" aria-hidden="true">
      <div className="bg-art-in">
        <div className="bg-art-float">
          <div className="bg-art-sheen" />
          <img className="bg-art-body" src={`${base}bg-body-v1.webp`} alt="" decoding="async" />
          <img className="bg-art-hair" src={`${base}bg-hair-v1.webp`} alt="" decoding="async" />
        </div>
      </div>
    </div>
  )
}
