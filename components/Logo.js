// The Eventrix mark (ticket E) next to the wordmark. The mark is a static file in /public so it is cached.
export default function Logo({ size = 28, text = true }) {
  return (
    <>
      <img src="/logo-mark.svg" width={size} height={size} alt="" className="logo-mark" />
      {text ? <><span className="lw">Event</span><span className="lw-x">rix</span></> : null}
    </>
  );
}
