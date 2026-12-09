import Link from "next/link";
export default function NotFound() {
  return (<><h1 style={{ marginTop: 28 }}>Not found</h1><p><Link href="/">Back to the start</Link></p></>);
}
