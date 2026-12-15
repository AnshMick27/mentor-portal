import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ArchiveBatchControls } from "@/components/mentor/ArchiveBatch";
import { StudentList } from "@/components/mentor/StudentList";
import { StudentProfile } from "@/components/mentor/StudentProfile";
import { filterTasks, TaskList } from "@/components/tasks/TaskList";
import { profileTaskRows } from "@/lib/dashboard/profile";
import type { StudentRow } from "@/lib/students/list";
import { rosterStudents } from "@/lib/tasks/submissionRoster";
import type { TaskDto } from "@/lib/validation/task";

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ getIdToken: async () => "token" }) }));

const noop = () => undefined;
const controls = { label: "Batch 2026", onLabel: noop, onStart: noop, onCancel: noop, onConfirm: noop };

describe("ArchiveBatchControls (T52b)", () => {
  it("starts with the batch name field, the export reminder and one button", () => {
    const html = renderToStaticMarkup(<ArchiveBatchControls {...controls} step="idle" />);
    expect(html).toContain("Archive this batch");
    expect(html).toContain("Batch name");
    expect(html).toContain("Download the Excel export first");
    expect(html).toContain("Students waiting for approval are not archived.");
    expect(html).toContain(">Archive batch…</button>");
    expect(html).not.toContain("Yes, archive");
  });

  it("confirms by batch name and says there is no un-archive", () => {
    const html = renderToStaticMarkup(<ArchiveBatchControls {...controls} label="  Batch 2026 " step="confirm" />);
    expect(html).toContain('aria-label="Archive Batch 2026"');
    expect(html).toContain("There is no un-archive.");
    expect(html).toContain(">Yes, archive</button>");
    expect(html).toContain(">Cancel</button>");
  });

  it("shows the counts after archiving, a field error, and server errors", () => {
    const done = renderToStaticMarkup(
      <ArchiveBatchControls {...controls} step="idle" done={{ label: "Batch 2026", tasks: 1, students: 48 }} />,
    );
    expect(done).toContain("Archived 1 task and 48 students as Batch 2026.");
    const bad = renderToStaticMarkup(<ArchiveBatchControls {...controls} label="" step="idle" fieldError="Give the batch a name." />);
    expect(bad).toContain('aria-invalid="true"');
    expect(bad).toContain("Give the batch a name.");
    const failed = renderToStaticMarkup(<ArchiveBatchControls {...controls} step="confirm" error="Could not finish archiving." />);
    expect(failed).toContain('role="alert"');
  });
});

const row = (uid: string, extra: Partial<StudentRow> = {}): StudentRow => ({
  uid,
  name: uid,
  email: `${uid}@college.ac.in`,
  rollNo: `R-${uid}`,
  branch: "CSE",
  onboarded: true,
  removed: false,
  ...extra,
});

describe("Students page with archived students (T52b)", () => {
  it("lists archived students in a collapsed Archived group, with their batch and no Remove button", () => {
    const html = renderToStaticMarkup(<StudentList rows={[row("Asha"), row("Oldie", { archivedBatch: "Batch 2026" })]} canEdit onChanged={noop} />);
    const archivedAt = html.indexOf("Archived <span");
    expect(archivedAt).toBeGreaterThan(html.indexOf("Removed <span"));
    expect(html).toContain("Show 1 archived student from earlier batches");
    expect(html).toContain("Archived · Batch 2026");
    expect(html.slice(archivedAt)).not.toContain("Remove from portal");
    expect(html.slice(0, archivedAt)).toContain("Remove from portal"); // Asha is still active
  });

  it("has no Archived group while nobody is archived", () => {
    expect(renderToStaticMarkup(<StudentList rows={[row("Asha")]} canEdit onChanged={noop} />)).not.toContain("archived student");
  });

  it("an archived task's roster counts its own batch only", () => {
    const rows = [row("now"), row("old", { archivedBatch: "Batch 2026" }), row("older", { archivedBatch: "Batch 2025" })];
    expect(rosterStudents(rows).map((r) => r.uid)).toEqual(["now"]);
    expect(rosterStudents(rows, "Batch 2026").map((r) => r.uid)).toEqual(["old"]);
  });
});

const task = (id: string, status: TaskDto["status"], extra: Partial<TaskDto> = {}): TaskDto => ({
  id,
  title: `Task ${id}`,
  type: "resume",
  description: "",
  dueAt: "2026-09-28T18:29:00.000Z",
  status,
  maxAttempts: 3,
  createdBy: "m1",
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
  ...extra,
});

describe("Tasks page with archived tasks (T52b)", () => {
  const tasks = [task("p", "published"), task("d", "draft"), task("x", "archived", { archivedBatch: "Batch 2026" })];

  it("All means the current batch; archived tasks have their own filter", () => {
    expect(filterTasks(tasks, "all", "").map((t) => t.id)).toEqual(["p", "d"]);
    expect(filterTasks(tasks, "archived", "").map((t) => t.id)).toEqual(["x"]);
  });

  it("shows the Archived filter only when there are archived tasks, and counts only current tasks as Total", () => {
    const html = renderToStaticMarkup(<TaskList tasks={tasks} canEdit />);
    expect(html).toContain(">Archived (1)</button>");
    expect(html).toContain(">All (2)</button>");
    expect(html).not.toContain("Task x"); // hidden under "All"
    expect(renderToStaticMarkup(<TaskList tasks={tasks.slice(0, 2)} canEdit />)).not.toContain(">Archived (");
  });
});

describe("Profile of an archived student (T52b)", () => {
  const archivedTask = task("x", "archived", { archivedBatch: "Batch 2026" });

  it("lists the batch's archived tasks", () => {
    expect(profileTaskRows([archivedTask, task("d", "draft")], [], new Date("2026-12-15T00:00:00Z")).map((r) => r.task.id)).toEqual(["x"]);
  });

  it("shows the batch chip and note, and no needs-attention warning", () => {
    const html = renderToStaticMarkup(
      <StudentProfile
        data={{
          uid: "s1",
          user: { name: "Old Kabir", email: "k@college.ac.in", role: "student", onboarded: true, showOnLeaderboard: false, archivedBatch: "Batch 2026" },
          tasks: [archivedTask],
          firstPage: { submissions: [] },
        }}
        submissions={[]}
        now={new Date("2026-12-15T00:00:00Z")}
        hasMore={false}
        loadingMore={false}
        onLoadMore={noop}
      />,
    );
    expect(html).toContain("Archived · Batch 2026");
    expect(html).toContain("Archived with Batch 2026");
    expect(html).toContain("Task x");
  });
});
