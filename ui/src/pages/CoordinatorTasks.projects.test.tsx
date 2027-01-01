// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CoordinatorTasks } from "./CoordinatorTasks";

const board = vi.hoisted(() => ({ props: [] as { projectById?: ReadonlyMap<string, { name: string }>; showProjects?: boolean }[] }));
const noop = vi.hoisted(() => vi.fn());

vi.mock("@/context/CompanyContext", () => ({ useCompany: () => ({ selectedCompanyId: "company-a" }) }));
vi.mock("@/context/DialogContext", () => ({ useDialogActions: () => ({ openNewIssue: noop }) }));
vi.mock("@/context/BreadcrumbContext", () => ({ useBreadcrumbs: () => ({ setBreadcrumbs: noop }) }));
vi.mock("@/hooks/useCoordinatorWorkspaceEnabled", () => ({ useCoordinatorWorkspaceEnabled: () => ({ userId: "user-a", loaded: true }) }));
vi.mock("@/components/KanbanBoard", () => ({
  KanbanBoard: (props: (typeof board.props)[number]) => { board.props.push(props); return null; },
}));
vi.mock("@/components/TaskListToolbar", () => ({
  TaskListToolbar: ({ filters, onLayoutChange }: { filters: { onChange: (patch: { projects: string[] }) => void }; onLayoutChange: (layout: string) => void }) => <>
    <button onClick={() => onLayoutChange("board")}>Board view</button>
    <button onClick={() => filters.onChange({ projects: ["project-alpha"] })}>Alpha only</button>
    <button onClick={() => filters.onChange({ projects: ["project-alpha", "project-beta"] })}>Alpha and Beta</button>
  </>,
}));

const projects = [
  { id: "project-alpha", companyId: "company-a", name: "Alpha", color: "#2563eb" },
  { id: "project-beta", companyId: "company-a", name: "Beta", color: null },
];
const task = (id: string, projectId: string) => ({
  id, identifier: id.toUpperCase(), companyId: "company-a", projectId, parentId: null, title: `${id} title`,
  status: "todo", priority: "medium", labels: [], labelIds: [],
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
});

it("shows project badges on the board unless it is filtered to one project", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (/\/companies\/company-a\/projects/.test(url)) return Response.json(projects);
    if (/\/companies\/company-a\/issues(\?|$)/.test(url)) return Response.json([task("alpha", "project-alpha"), task("beta", "project-beta")]);
    return Response.json([]);
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const click = (label: string) => act(async () => {
    [...container.querySelectorAll("button")].find(button => button.textContent === label)!.click();
  });
  const last = () => board.props.at(-1)!;

  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={["/issues?view=all"]}>
            <TooltipProvider><CoordinatorTasks /></TooltipProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
    await click("Board view");
    await vi.waitFor(() => expect(last().projectById?.get("project-beta")?.name).toBe("Beta"));
    expect(last().showProjects).toBe(true);

    await click("Alpha only");
    await vi.waitFor(() => expect(last().showProjects).toBe(false));

    await click("Alpha and Beta");
    await vi.waitFor(() => expect(last().showProjects).toBe(true));
  } finally {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
