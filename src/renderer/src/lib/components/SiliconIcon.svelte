<script module>
  let nextSiliconIconId = 0
</script>

<script>
  let {
    size = 16,
    class: className = '',
    title = ''
  } = $props()

  const uid = `silicon-g-${++nextSiliconIconId}`
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="36 33 124 124"
  class={className}
  aria-hidden={title ? undefined : 'true'}
  role={title ? 'img' : undefined}
>
  {#if title}
    <title>{title}</title>
  {/if}
  <defs>
    <linearGradient
      id="{uid}-0"
      gradientUnits="objectBoundingBox"
      x1="0.36071037420448"
      y1="0.140433338488334"
      x2="0.813062506799143"
      y2="0.818127315728231"
      spreadMethod="repeat"
    >
      <stop stop-color="#515f6c" offset="0" stop-opacity="1" />
      <stop stop-color="#353c4d" offset="1" stop-opacity="1" />
    </linearGradient>
    <linearGradient
      id="{uid}-1"
      gradientUnits="objectBoundingBox"
      x1="0.348862223226942"
      y1="0.359213222229101"
      x2="0.577635358671739"
      y2="0.583361534761479"
      spreadMethod="pad"
    >
      <stop stop-color="#3e4751" offset="0" stop-opacity="1" />
      <stop stop-color="#323744" offset="1" stop-opacity="1" />
    </linearGradient>
    <linearGradient
      id="{uid}-2"
      gradientUnits="objectBoundingBox"
      x1="0.355275521947501"
      y1="0.547900242823948"
      x2="0.592925191269215"
      y2="0.859911869068323"
      spreadMethod="pad"
    >
      <stop stop-color="#444f5e" offset="0" stop-opacity="1" />
      <stop stop-color="#3c4251" offset="1" stop-opacity="1" />
    </linearGradient>
    <linearGradient
      id="{uid}-3"
      gradientUnits="objectBoundingBox"
      x1="0.206349209305787"
      y1="0.223765441434982"
      x2="0.904761901923586"
      y2="0.972222233536048"
      spreadMethod="pad"
    >
      <stop stop-color="#55626e" offset="0" stop-opacity="1" />
      <stop stop-color="#485062" offset="1" stop-opacity="1" />
    </linearGradient>
  </defs>
  <path
    transform="translate(44.8706118355065, 43.1374122367101)"
    fill="url(#{uid}-0)"
    fill-rule="evenodd"
    d="M0 78.1866L68.3651 46.4112L52.3811 0L40.0562 1.92578L18.2949 27.9238L0 78.1866"
  />
  <path
    transform="translate(96.6740220661986, 42.7522567703109)"
    fill="url(#{uid}-1)"
    fill-rule="evenodd"
    d="M24.2648 57.1956L54.6921 98.2146L19.4504 21.9539C13.2237 14.6359 6.22668 7.31795 0 0L16.2365 46.5661L24.2648 57.1956"
  />
  <path
    transform="translate(44.6557673416099, 89.4034904555326)"
    fill="url(#{uid}-2)"
    fill-rule="evenodd"
    d="M89.1635 57.8207L55.8475 56.0875L30.2347 45.1106L10.9769 44.5329L0 31.6302L69.1074 0L106.565 50.9383"
  />
  <path
    transform="translate(83.3399944850974, 71.459995271239)"
    fill="url(#{uid}-3)"
    fill-rule="evenodd"
    d="M23.22 0L0 31.68L45.36 38.88L23.22 0"
  />
</svg>
