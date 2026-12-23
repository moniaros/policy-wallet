import React from "react"
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
const actions = vi.hoisted(() => ({ remove: vi.fn(), role: vi.fn(), create: vi.fn(), invite: vi.fn(), accept: vi.fn(), decline: vi.fn(), leave: vi.fn(), clients: vi.fn(), transfer: vi.fn() }))
vi.mock("@/app/(protected)/team/actions", () => ({ removeMemberAction: actions.remove, updateRoleAction: actions.role, createAgencyAction: actions.create, inviteMemberAction: actions.invite, acceptInviteAction: actions.accept, declineInviteAction: actions.decline, leaveTeamAction: actions.leave, getMemberClientsAction: actions.clients, transferCustomerAction: actions.transfer }))
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en", t: { common: { actions: "Actions", cancel: "Cancel", confirm: "Confirm", loading: "Loading" }, agentPages: { opportunities: { status: {} } } } }) }))
import { TeamClient } from "@/app/(protected)/team/TeamClient"
import type { TeamOverview } from "@/lib/services/team.service"
const team = (viewerRole: "owner" | "manager" | "member"): TeamOverview => ({
 tenantId: "t", tenantName: "Sample agency", viewerRole, revenueScope: viewerRole === "member" ? "own" : "team",
 members: [
  { id: "m1", userId: "u1", name: "Colleague", email: "test@example.test", role: "member", status: "active", joinedAt: null, customerCount: 1, pipelineValue: 0, wonValue: 0, revenueVisible: viewerRole !== "member" },
  { id: "m2", userId: "u2", name: "Manager", email: "manager@example.test", role: "manager", status: "active", joinedAt: null, customerCount: 0, pipelineValue: 0, wonValue: 0, revenueVisible: viewerRole !== "member" },
 ], stats: { totalMembers: 2, activeMembers: 2, totalCustomers: 1, totalPipeline: 0, totalWon: 0 }
})
afterEach(cleanup)
beforeEach(() => { vi.clearAllMocks(); actions.remove.mockResolvedValue({ error: "Forbidden" }) })
describe("agency outcomes and scope", () => {
 it("keeps a rejected action available and reports its failure", async () => {
  render(<TeamClient team={team("owner")} pipeline={[]} />)
  fireEvent.click(screen.getByRole("button", { name: "Actions: Colleague" }))
  fireEvent.click(screen.getByRole("button", { name: "Remove" }))
  // One tap opens the question; it removes nobody.
  expect(actions.remove).not.toHaveBeenCalled()
  const confirm = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" })
  fireEvent.click(confirm())
  expect(await screen.findByRole("alert")).toHaveTextContent("Please try again")
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  actions.remove.mockResolvedValue({ success: true })
  fireEvent.click(screen.getByRole("button", { name: "Remove" }))
  fireEvent.click(confirm())
  await waitFor(() => expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument())
  expect(actions.remove).toHaveBeenCalledTimes(2)
 })
 it("moves a client only after both advisors and the client are chosen, and says what changes", async () => {
  actions.clients.mockResolvedValue({ clients: [{ id: "r1", name: "Client one" }] })
  actions.transfer.mockResolvedValue({ error: "ALREADY_THEIR_CLIENT" })
  render(<TeamClient team={team("manager")} pipeline={[]} />)
  fireEvent.click(screen.getByRole("button", { name: "Move a client" }))
  const dialog = within(screen.getByRole("dialog"))
  expect(dialog.getByText("The current advisor stops seeing the client's policies.")).toBeInTheDocument()
  const move = () => dialog.getByRole("button", { name: "Transfer" })
  expect(move()).toBeDisabled()
  fireEvent.change(dialog.getByLabelText("Current advisor"), { target: { value: "u1" } })
  await dialog.findByRole("option", { name: "Client one" })
  expect(within(dialog.getByLabelText("New advisor")).queryByRole("option", { name: "Colleague" })).toBeNull()
  fireEvent.change(dialog.getByLabelText("Client"), { target: { value: "r1" } })
  expect(move()).toBeDisabled()
  fireEvent.change(dialog.getByLabelText("New advisor"), { target: { value: "u2" } })
  fireEvent.click(move())
  expect(await dialog.findByRole("alert")).toHaveTextContent("Only the client can reconnect them")
  expect(actions.transfer).toHaveBeenCalledWith("r1", "u2")
 })
 it("offers a plain member no way to move clients", () => {
  render(<TeamClient team={team("member")} pipeline={[]} />)
  expect(screen.queryByRole("button", { name: "Move a client" })).toBeNull()
 })
 it("lets an invited advisor answer, and says what joining opens before they do", async () => {
  actions.accept.mockResolvedValue({ error: "EMAIL_NOT_VERIFIED" })
  render(<TeamClient team={null} pipeline={[]} invite={{ tenantName: "Sample agency", role: "manager", invitedByName: null }} />)
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sample agency")
  expect(screen.getByText(/the owner and managers see your opportunities/)).toBeVisible()
  fireEvent.click(screen.getByRole("button", { name: "Accept" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("Confirm your email address first")
  fireEvent.click(screen.getByRole("button", { name: "Decline" }))
  expect(actions.decline).not.toHaveBeenCalled()
 })
 it("labels hidden financial facts and own-scope totals without offering forbidden controls", () => {
  render(<TeamClient team={team("member")} pipeline={[]} />)
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sample agency")
  expect(screen.getAllByText("Not visible with your access")).toHaveLength(2)
  expect(screen.getByText("Your pipeline value")).toBeVisible()
  expect(screen.queryByText("Pipeline Value")).not.toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "Invite Member" })).not.toBeInTheDocument()
  expect(screen.queryByRole("button", { name: /Actions:/ })).not.toBeInTheDocument()
 })
 it("lets managers remove members, but not change roles or manage other managers", () => {
  render(<TeamClient team={team("manager")} pipeline={[]} />)
  expect(screen.queryByRole("button", { name: "Actions: Manager" })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Actions: Colleague" }))
  expect(screen.getByRole("button", { name: "Remove" })).toBeVisible()
  expect(screen.queryByRole("button", { name: "Change Role" })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Invite Member" }))
  expect(within(screen.getByRole("combobox", { name: "Role" })).queryByRole("option", { name: "Manager" })).not.toBeInTheDocument()
 })
 it("explains the team-seat prerequisite before asking for agency data", () => {
  render(<TeamClient team={null} pipeline={[]} canCreateAgency={false} />)
  expect(screen.getByRole("link", { name: "View team plans" })).toHaveAttribute("href", "/agent/pricing")
  expect(screen.queryByLabelText(/Agency Name/)).not.toBeInTheDocument()
 })
 it("preserves entered data and localises a changed entitlement rejection", async () => {
  actions.create.mockResolvedValue({ error: "UPGRADE_REQUIRED" })
  render(<TeamClient team={null} pipeline={[]} canCreateAgency />)
  fireEvent.change(screen.getByLabelText(/Agency Name/), { target: { value: "My agency" } })
  fireEvent.click(screen.getByRole("button", { name: "Create Agency" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("available team seat")
  expect(screen.getByLabelText(/Agency Name/)).toHaveValue("My agency")
  expect(screen.queryByText("UPGRADE_REQUIRED")).not.toBeInTheDocument()
 })
})
