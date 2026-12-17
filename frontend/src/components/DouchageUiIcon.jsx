export default function DouchageUiIcon({ name }) {
  const paths = {
    box: <><path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" /></>,
    barcode: <><path d="M3 5v14M6 5v14M10 5v14M12 5v14M16 5v14M20 5v14" /></>,
    user: <><circle cx="12" cy="7" r="4" /><path d="M4 22v-2a8 8 0 0 1 16 0v2z" /></>,
    layers: <><path d="m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7v1" /></>,
    play: <path d="m7 4 14 8-14 8z" />,
  }
  return <svg className="douchage-ui-icon" viewBox="0 0 24 24" width="24" height="24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
