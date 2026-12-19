import { useParams } from "@solidjs/router";
import TiptapReviewEditor from "../components/TiptapReviewEditor";

export default function EditorPage() {
  const params = useParams();

  return (
    <TiptapReviewEditor
      subjectId={params.subject ?? ""}
      seasonId={params.season ?? ""}
    />
  );
}
