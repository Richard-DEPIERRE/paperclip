// @vitest-environment jsdom

import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import type { Issue, IssueStatus } from "@paperclipai/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getKanbanColumnTone, KanbanBoard, resolveKanbanTargetStatus } from "./KanbanBoard";
import { applyOptimisticIssueFieldUpdate } from "../lib/optimistic-issue-comments";

vi.mock("@/lib/router", () => ({
  Link: ({
    children,
    to,
    disableIssueQuicklook: _disableIssueQuicklook,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string;
    disableIssueQuicklook?: boolean;
  }) => (
    <a href={to} {...props}>{children}</a>
  ),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const mountedRoots: Root[] = [];

function act(callback: () => void): void {
  flushSync(callback);
}

function createIssue(index: number, status: IssueStatus): Issue {
  return {
    id: `issue-${status}-${index}`,
    identifier: `PAP-${index}`,
    companyId: "company-1",
    projectId: null,
    projectWorkspaceId: null,
    goalId: null,
    parentId: null,
    title: `Issue ${index}`,
    description: null,
    status,
    workMode: "standard",
    priority: "medium",
    reviewPolicy: null,
    assigneeAgentId: index === 1 ? "agent-1" : null,
    assigneeUserId: null,
    responsibleUserId: null,
    createdByAgentId: null,
    createdByUserId: null,
    issueNumber: index,
    requestDepth: 0,
    billingCode: null,
    assigneeAdapterOverrides: null,
    executionWorkspaceId: null,
    executionWorkspacePreference: null,
    executionWorkspaceSettings: null,
    checkoutRunId: null,
    executionRunId: null,
    executionAgentNameKey: null,
    executionLockedAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    hiddenAt: null,
    createdAt: new Date("2026-05-05T00:00:00.000Z"),
    updatedAt: new Date("2026-05-05T00:00:00.000Z"),
    labels: [],
    labelIds: [],
    myLastTouchAt: null,
    lastExternalCommentAt: null,
    lastActivityAt: null,
    isUnreadForMe: false,
  };
}

function createIssues(count: number, status: IssueStatus): Issue[] {
  return Array.from({ length: count }, (_, index) => createIssue(index + 1, status));
}

function renderBoard(
  props: Partial<React.ComponentProps<typeof KanbanBoard>> & { issues: Issue[] },
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  mountedRoots.push(root);

  const render = (nextProps: Partial<React.ComponentProps<typeof KanbanBoard>> & { issues: Issue[] }) => {
    act(() => {
      root.render(
        <KanbanBoard
          agents={[{ id: "agent-1", name: "Codex" }]}
          liveIssueIds={new Set(["issue-todo-1"])}
          onUpdateIssue={vi.fn()}
          {...nextProps}
        />,
      );
    });
  };

  render(props);

  return { container, root, render };
}

describe("KanbanBoard", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    while (mountedRoots.length > 0) {
      const root = mountedRoots.pop();
      if (root) {
        act(() => root.unmount());
      }
    }
    document.body.innerHTML = "";
  });

  it("limits visible cards and reveals more cards per column", () => {
    const { container } = renderBoard({
      issues: createIssues(60, "todo"),
      compactCards: true,
      initialVisibleCount: 50,
      revealIncrement: 50,
    });

    expect(container.textContent).toContain("Showing 50 of 60");
    expect(container.textContent).toContain("Show 10 more");
    expect(container.textContent).toContain("Issue 50");
    expect(container.textContent).not.toContain("Issue 51");

    const showMoreButton = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Show 10 more"),
    );
    expect(showMoreButton).toBeTruthy();

    act(() => {
      showMoreButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(container.textContent).toContain("Issue 60");
    expect(container.textContent).not.toContain("Show 10 more");
  });

  it("resets visible counts when the column page size changes", () => {
    const issues = createIssues(60, "todo");
    const { container, render } = renderBoard({
      issues,
      initialVisibleCount: 50,
      revealIncrement: 50,
    });

    const showMoreButton = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Show 10 more"),
    );
    expect(showMoreButton).toBeTruthy();

    act(() => {
      showMoreButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(container.textContent).toContain("Issue 60");

    render({
      issues,
      initialVisibleCount: 10,
      revealIncrement: 10,
    });

    expect(container.textContent).toContain("Showing 10 of 60");
    expect(container.textContent).toContain("Show 10 more");
    expect(container.textContent).toContain("Issue 10");
    expect(container.textContent).not.toContain("Issue 11");
  });

  it("renders collapsed statuses as rails without cards", () => {
    const { container } = renderBoard({
      issues: createIssues(3, "done"),
      collapsedStatuses: ["done"],
    });

    expect(container.textContent).toContain("Done");
    expect(container.textContent).toContain("3");
    expect(container.textContent).not.toContain("Issue 1");
  });

  it("gives every column a status-hued tone", () => {
    expect(getKanbanColumnTone("backlog").body).toContain("bg-muted/30");
    expect(getKanbanColumnTone("todo").body).toContain("amber");
    expect(getKanbanColumnTone("in_progress").body).toContain("blue");
    expect(getKanbanColumnTone("in_review").body).toContain("violet");
    expect(getKanbanColumnTone("blocked").body).toContain("red");
    expect(getKanbanColumnTone("done").body).toContain("green");
    expect(getKanbanColumnTone("cancelled").body).toContain("bg-muted/25");
    expect(getKanbanColumnTone("cancelled").card).toContain("opacity-80");
  });

  it("ghosts cancelled lane cards", () => {
    const { container } = renderBoard({
      issues: createIssues(1, "cancelled"),
    });

    const card = container.querySelector('a[href="/issues/PAP-1"]')?.parentElement;

    expect(card?.className).toContain("bg-muted/35");
    expect(card?.className).toContain("opacity-80");
  });

  it("keeps core issue signals in compact cards", () => {
    const { container } = renderBoard({
      issues: createIssues(1, "todo"),
      compactCards: true,
    });

    expect(container.textContent).toContain("PAP-1");
    expect(container.textContent).toContain("Issue 1");
    expect(container.textContent).toContain("Codex");
    expect(container.textContent).toContain("Live");
  });

  it("shows the project chip on cards that have a project", () => {
    const withProject = { ...createIssue(1, "todo"), projectId: "project-1" };
    const unknownProject = { ...createIssue(2, "todo"), projectId: "project-missing" };
    const withoutProject = createIssue(3, "todo");
    const { container } = renderBoard({
      issues: [withProject, unknownProject, withoutProject],
      projects: [{ id: "project-1", name: "Leads Organizer", color: "#2563eb", icon: "rocket" }],
    });

    const cardLink = (identifier: string) => container.querySelector(`a[href="/issues/${identifier}"]`);
    const chip = cardLink("PAP-1")?.querySelector('[data-testid="kanban-project-chip"]');
    expect(chip?.textContent).toBe("Project: Leads Organizer");
    expect(chip?.getAttribute("title")).toBe("Leads Organizer");
    // The tile is decorative; the name is read as part of the card link.
    expect(chip?.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(cardLink("PAP-1")?.textContent).toContain("Project: Leads Organizer");
    expect(cardLink("PAP-2")?.querySelector('[data-testid="kanban-project-chip"]')).toBeNull();
    expect(cardLink("PAP-3")?.querySelector('[data-testid="kanban-project-chip"]')).toBeNull();
  });

  it("labels the assignee for screen readers", () => {
    const unknownAgent = { ...createIssue(2, "todo"), assigneeAgentId: "agent-missing-123" };
    const { container } = renderBoard({ issues: [createIssue(1, "todo"), unknownAgent, createIssue(3, "todo")] });

    const cardLink = (identifier: string) => container.querySelector(`a[href="/issues/${identifier}"]`);
    expect(cardLink("PAP-1")?.textContent).toContain("Assignee: Codex");
    expect(cardLink("PAP-2")?.textContent).toContain("Assignee: agent-mi");
    expect(cardLink("PAP-3")?.textContent).not.toContain("Assignee:");
  });

  it("reads the assignee before the project chip, matching the visual order", () => {
    const issue = { ...createIssue(1, "todo"), projectId: "project-1" };
    const { container } = renderBoard({
      issues: [issue],
      projects: [{ id: "project-1", name: "Leads Organizer", color: null, icon: null }],
    });

    const text = container.querySelector('a[href="/issues/PAP-1"]')?.textContent ?? "";
    expect(text.indexOf("Assignee: Codex")).toBeGreaterThan(-1);
    expect(text.indexOf("Assignee: Codex")).toBeLessThan(text.indexOf("Project: Leads Organizer"));
  });

  it("truncates the project chip, never the assignee, when the row is full", () => {
    const unknownAgent = { ...createIssue(2, "todo"), assigneeAgentId: "agent-missing-123", projectId: "project-1" };
    const { container } = renderBoard({
      issues: [{ ...createIssue(1, "todo"), projectId: "project-1" }, unknownAgent],
      projects: [{ id: "project-1", name: "Leads Organizer", color: null, icon: null }],
    });

    const cardLink = (identifier: string) => container.querySelector(`a[href="/issues/${identifier}"]`);
    // jsdom does no layout: check the flex rules. Any shrinkable assignee loses
    // its share of the overflow, however small, and shows an ellipsis.
    expect(cardLink("PAP-1")?.querySelector('[title="Codex"]')?.className).toContain("shrink-0");
    const fallback = Array.from(cardLink("PAP-2")?.querySelectorAll("span") ?? []).find((span) => span.textContent === "agent-mi");
    expect(fallback?.className).toContain("shrink-0");
    expect(cardLink("PAP-1")?.querySelector('[data-testid="kanban-project-chip"]')?.className).toContain("min-w-0");
  });

  it("hides project chips when no projects are passed", () => {
    const { container } = renderBoard({
      issues: [{ ...createIssue(1, "todo"), projectId: "project-1" }],
    });

    expect(container.querySelector('[data-testid="kanban-project-chip"]')).toBeNull();
  });

  it("resolves drop targets from status rails and cards", () => {
    const issues = [
      createIssue(1, "todo"),
      createIssue(2, "blocked"),
    ];

    expect(resolveKanbanTargetStatus("done", issues)).toBe("done");
    expect(resolveKanbanTargetStatus("issue-blocked-2", issues)).toBe("blocked");
    expect(resolveKanbanTargetStatus("missing", issues)).toBeNull();
  });

  it("moves a cached card into its new column before the server responds", () => {
    const issue = { ...createIssue(1, "todo"), displayStatus: "todo" as const };
    const { container, render } = renderBoard({ issues: [issue] });
    const column = () => container.querySelector('a[href="/issues/PAP-1"]')?.closest('[data-issue-row-details]')?.parentElement?.parentElement;
    expect(column()?.textContent).toContain("Todo");
    render({ issues: [applyOptimisticIssueFieldUpdate(issue, { status: "done" })!] });
    expect(column()?.textContent).toContain("Done");
  });
});


it("keeps Monitoring derived rather than allowing a drag to manufacture it", () => {
  expect(resolveKanbanTargetStatus("monitoring", [])).toBeNull();
});
