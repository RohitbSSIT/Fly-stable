import { notFound } from "next/navigation";

// The app has two root layouts (public site and portal), so unknown URLs are routed here to get
// the public site's 404 page.
export default function Missing() {
  notFound();
}
