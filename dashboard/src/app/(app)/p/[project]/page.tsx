import { redirect } from "next/navigation";

/** O endereço do projeto sem a seção, digitado à mão. */
export default async function ProjectPage({ params }: { params: Promise<{ project: string }> }) {
  redirect(`/p/${(await params).project}/flags`);
}
