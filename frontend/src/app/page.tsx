import { redirect } from "next/navigation";

// La homepage redirige al login
export default function Home() {
  redirect("/login");
}
