"use client"

import { useState, useMemo, useRef, useEffect } from "react"
import { format, addMonths, startOfMonth, differenceInMonths, parseISO, isValid } from "date-fns"
import { ChevronDown, Plus, Trash2, Briefcase, CalendarIcon, MoreHorizontal, Layers, Users, Timer, Coins, Building2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { getEffectiveFteCost, saveStakeholderFteCost } from "@/lib/stakeholder-fte-cost"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { createClient } from "@/lib/db/client"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"

// --- Types ---

type RowType = "section" | "workpackage" | "resource-group" | "resource" | "cost-group" | "cost"

interface BaseRow {
  id: string
  parentId: string | null
  type: RowType
  expanded?: boolean
}

interface SectionRow extends BaseRow {
  type: "section"
  title: string
}

interface WorkPackage extends BaseRow {
  type: "workpackage"
  title: string
  start: string // ISO date YYYY-MM-DD
  durationMonths: number
  progress?: number
  position: number
}

interface ResourceGroupRow extends BaseRow {
  type: "resource-group"
  title: string
  position: number
}

interface ResourceRow extends BaseRow {
  type: "resource"
  title: string
  roleId: string | null
  stakeholderId: string | null
  costPerFte?: number | null
  values: Record<string, number | null>
  position: number
}

interface CostGroupRow extends BaseRow {
  type: "cost-group"
  title: string
}

interface CostItem extends BaseRow {
  type: "cost"
  title: string
  category: "Business" | "IT"
  values: Record<string, number | null>
  position: number
}

type Row = SectionRow | WorkPackage | ResourceGroupRow | ResourceRow | CostGroupRow | CostItem

// Rows as returned by /api/db (see db/migrations; NUMERIC columns arrive as numbers)
type ResourceGroupRecord = { id: string; title: string; position: number }
type ResourceRecord = {
  id: string
  parent_id: string | null
  title: string
  role_id: string | null
  stakeholder_id: string | null
  cost_per_fte: number | null
  monthly_fte: Record<string, number | null> | null
  position: number
}
type WorkPackageRecord = {
  id: string
  parent_id: string | null
  title: string
  start_date: string
  duration_months: number
  progress: number | null
  position: number
}
type CostItemRecord = {
  id: string
  parent_id: string | null
  title: string
  category: "Business" | "IT"
  monthly_values: Record<string, number | null> | null
  position: number
}

// --- Helper Functions ---

const getMonthKey = (date: Date) => format(date, "yyyy-MM")

const generateTimelineMonths = (startStr: string, endStr: string) => {
  const start = startOfMonth(parseISO(startStr))
  const end = startOfMonth(parseISO(endStr))
  const months = []
  let current = start

  while (current <= end) {
    months.push(current)
    current = addMonths(current, 1)
  }
  return months
}

// Months the timeline shows at first: from the first to the last work package (at least a year), or a
// year from this month when there are none yet.
const defaultViewRange = (workPackages: Pick<WorkPackage, "start" | "durationMonths">[] = []) => {
  const packages = workPackages.filter((wp) => isValid(parseISO(wp.start)))
  const starts = packages.map((wp) => startOfMonth(parseISO(wp.start)).getTime())
  const ends = packages.map((wp) =>
    addMonths(startOfMonth(parseISO(wp.start)), Math.max(Math.ceil(wp.durationMonths), 1) - 1).getTime(),
  )
  const start = starts.length > 0 ? new Date(Math.min(...starts)) : startOfMonth(new Date())
  const end = new Date(Math.max(addMonths(start, 11).getTime(), ...ends))
  return { start: format(start, "yyyy-MM-dd"), end: format(end, "yyyy-MM-dd") }
}

const hasChildren = (parentId: string, rows: Row[]): boolean => {
  return rows.some((r) => r.type === "workpackage" && r.parentId === parentId)
}

const hasCostChildren = (parentId: string, rows: Row[]): boolean => {
  return rows.some((r) => r.type === "cost" && r.parentId === parentId)
}

const getCalculatedDates = (parentId: string, rows: Row[]): { start: string; durationMonths: number } | null => {
  const children = rows.filter((r) => r.type === "workpackage" && r.parentId === parentId) as WorkPackage[]

  if (children.length === 0) return null

  // Find earliest start date
  const startDates = children.map((c) => parseISO(c.start)).filter((d) => isValid(d))
  if (startDates.length === 0) return null

  const earliestStart = new Date(Math.min(...startDates.map((d) => d.getTime())))

  // Find latest end date
  const endDates = children
    .map((c) => {
      const start = parseISO(c.start)
      return addMonths(start, c.durationMonths)
    })
    .filter((d) => isValid(d))

  if (endDates.length === 0) return null

  const latestEnd = new Date(Math.max(...endDates.map((d) => d.getTime())))

  const duration = differenceInMonths(latestEnd, earliestStart)

  return {
    start: format(earliestStart, "yyyy-MM-dd"),
    durationMonths: Math.max(1, duration),
  }
}

const getChildrenSum = (parentId: string, monthKey: string, rows: Row[]): number => {
  const children = rows.filter((r) => r.type === "cost" && r.parentId === parentId) as CostItem[]
  return children.reduce((sum, child) => {
    const childValue = child.values[monthKey] || 0
    return sum + childValue + getChildrenSum(child.id, monthKey, rows)
  }, 0)
}

// --- Components ---

const TimelineHeader = ({
  months,
  cellWidth,
}: {
  months: Date[]
  cellWidth: number
}) => {
  return (
    <div className="flex border-b border-border sticky top-0 bg-primary-foreground z-20 shadow-sm h-10">
      {months.map((month) => (
        <div
          key={getMonthKey(month)}
          className="flex-shrink-0 border-r border-border/50 flex flex-col items-center justify-center text-xs font-medium text-muted-foreground bg-primary-foreground h-full sticky"
          style={{ width: cellWidth }}
        >
          <span className="font-bold text-foreground/80">{format(month, "MMM")}</span>
          <span className="text-[9px] opacity-60">{format(month, "yy")}</span>
        </div>
      ))}
    </div>
  )
}

const WorkPackageBar = ({
  row,
  months,
  cellWidth,
}: {
  row: WorkPackage
  months: Date[]
  cellWidth: number
}) => {
  if (!row.start || !isValid(parseISO(row.start))) return null

  const startDate = startOfMonth(parseISO(row.start))
  const startKey = getMonthKey(startDate)
  const startIndex = months.findIndex((m) => getMonthKey(m) === startKey)

  let offset = 0
  let width = 0

  if (startIndex >= 0) {
    offset = startIndex * cellWidth
  } else {
    const diff = differenceInMonths(startDate, months[0])
    offset = diff * cellWidth
  }

  width = row.durationMonths * cellWidth

  if (offset + width < 0) return null

  return (
    <div className="relative h-full w-full overflow-visible group pointer-events-none">
      <div
        className={cn(
          "absolute top-1/2 -translate-y-1/2 h-5 rounded shadow-sm border pointer-events-auto transition-colors cursor-pointer flex items-center",
          row.progress === 100
            ? "bg-emerald-500 border-emerald-600 hover:bg-emerald-600"
            : "bg-indigo-500 border-indigo-600 hover:bg-indigo-600",
        )}
        style={{ left: offset, width: Math.max(width, 4) }}
      >
        {row.progress !== undefined && (
          <div className="h-full bg-white/20 rounded-l" style={{ width: `${row.progress}%` }} />
        )}
      </div>
    </div>
  )
}

export default function RoadmapPlanner({
  portfolioItemId,
  roles = [],
  stakeholders = [],
  onStakeholderUpdate,
  onStakeholderFteCostChange,
}: {
  portfolioItemId: string
  roles?: Array<{ id: string; title: string; category?: "Business" | "IT" }>
  stakeholders?: Array<{
    id: string
    name: string
    fte_cost_per_year?: number | null
    roles?: Array<{ id: string; title: string }>
  }>
  onStakeholderUpdate?: () => Promise<void>
  onStakeholderFteCostChange?: (stakeholderId: string, fteCostPerYear: number | null) => void
}) {
  const { toast } = useToast()
  const [rows, setRows] = useState<Row[]>([
    {
      id: "sec-wp",
      parentId: null,
      type: "section",
      title: "Project Roadmap",
      expanded: true,
    },
    // Resources Section
    {
      id: "sec-resources",
      parentId: null,
      type: "section",
      title: "Team & Staffing",
      expanded: true,
    },
    // Costs Section
    {
      id: "sec-costs",
      parentId: null,
      type: "section",
      title: "Budget & Costs",
      expanded: true,
    },
  ])
  const [viewStart, setViewStart] = useState(() => defaultViewRange().start)
  const [viewEnd, setViewEnd] = useState(() => defaultViewRange().end)
  // Controlling on = show money (cost/FTE input, monthly costs, group cost totals).
  // Off = hide all money-related figures for persons/resources.
  const [controllingEnabled, setControllingEnabled] = useState(true)
  const [columnWidth, setColumnWidth] = useState(81)
  const [loading, setLoading] = useState(true)
  const updateTimerRef = useRef<Record<string, NodeJS.Timeout>>({})
  const leftPanelRef = useRef<HTMLDivElement>(null)
  const rightPanelRef = useRef<HTMLDivElement>(null)
  const isSyncingLeftRef = useRef(false)
  const isSyncingRightRef = useRef(false)
  const db = createClient()

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const leftPanel = leftPanelRef.current
      const rightPanel = rightPanelRef.current

      if (!leftPanel || !rightPanel) {
        return
      }

      const handleLeftScroll = () => {
        if (isSyncingRightRef.current) return
        isSyncingLeftRef.current = true
        rightPanel.scrollTop = leftPanel.scrollTop
        requestAnimationFrame(() => {
          isSyncingLeftRef.current = false
        })
      }

      const handleRightScroll = () => {
        if (isSyncingLeftRef.current) return
        isSyncingRightRef.current = true
        leftPanel.scrollTop = rightPanel.scrollTop
        requestAnimationFrame(() => {
          isSyncingRightRef.current = false
        })
      }

      leftPanel.addEventListener("scroll", handleLeftScroll, { passive: true })
      rightPanel.addEventListener("scroll", handleRightScroll, { passive: true })

      return () => {
        leftPanel.removeEventListener("scroll", handleLeftScroll)
        rightPanel.removeEventListener("scroll", handleRightScroll)
      }
    }, 100)

    return () => {
      clearTimeout(timeoutId)
    }
  }, [rows]) // Added rows dependency to re-run after content loads

  const fetchResourceGroups = async () => {
    const { data, error } = await db
      .from("resource_groups")
      .select("*")
      .eq("portfolio_item_id", portfolioItemId)
      .order("position", { ascending: true })

    if (error) {
      console.error("Error fetching resource groups:", error)
      return
    }

    const resourceGroups: ResourceGroupRow[] = (data || []).map((rg: ResourceGroupRecord) => ({
      id: rg.id,
      parentId: "sec-resources",
      type: "resource-group",
      title: rg.title,
      position: rg.position,
      expanded: true,
    }))

    setRows((prev) => {
      const nonResourceGroupRows = prev.filter((r) => r.type !== "resource-group")
      return [...nonResourceGroupRows, ...resourceGroups]
    })
  }

  const fetchResources = async () => {
    const { data, error } = await db
      .from("resources")
      .select("*")
      .eq("portfolio_item_id", portfolioItemId)
      .order("position", { ascending: true })

    if (error) {
      console.error("Error fetching resources:", error)
      return
    }

  const resources: ResourceRow[] = (data || []).map((r: ResourceRecord) => {
    return {
      id: r.id,
      parentId: r.parent_id || "sec-resources",
      type: "resource",
      title: r.title,
      roleId: r.role_id,
      stakeholderId: r.stakeholder_id,
      costPerFte: r.cost_per_fte,
      values: r.monthly_fte || {},
      position: r.position,
      expanded: false,
    }
  })

    setRows((prev) => {
      const nonResourceRows = prev.filter((r) => r.type !== "resource")
      return [...nonResourceRows, ...resources]
    })
  }

  const fetchWorkPackages = async () => {
    setLoading(true)
    const { data, error } = await db
      .from("workpackages")
      .select("*")
      .eq("portfolio_item_id", portfolioItemId)
      .order("position", { ascending: true })

    if (error) {
      console.error("Error fetching workpackages:", error)
      setLoading(false)
      return
    }

    const workPackages: WorkPackage[] = (data || []).map((wp: WorkPackageRecord) => ({
      id: wp.id,
      parentId: wp.parent_id || "sec-wp",
      type: "workpackage",
      title: wp.title,
      start: wp.start_date,
      durationMonths: Number(wp.duration_months),
      progress: wp.progress ?? undefined,
      position: wp.position,
      expanded: false,
    }))

    setRows((prev) => {
      const nonWorkPackageRows = prev.filter((r) => r.type !== "workpackage")
      return [...nonWorkPackageRows, ...workPackages]
    })
    const range = defaultViewRange(workPackages)
    setViewStart(range.start)
    setViewEnd(range.end)
    setLoading(false)
  }

  const fetchCostItems = async () => {
    const { data, error } = await db
      .from("cost_items")
      .select("*")
      .eq("portfolio_item_id", portfolioItemId)
      .order("position", { ascending: true })

    if (error) {
      console.error("Error fetching cost items:", error)
      return
    }

    const costItems: CostItem[] = (data || []).map((item: CostItemRecord) => ({
      id: item.id,
      parentId: item.parent_id || "sec-costs",
      type: "cost",
      title: item.title,
      category: item.category,
      values: item.monthly_values || {},
      position: item.position,
      expanded: false,
    }))

    setRows((prev) => {
      const nonCostRows = prev.filter((r) => r.type !== "cost")
      return [...nonCostRows, ...costItems]
    })
  }

  useEffect(() => {
    fetchWorkPackages()
    fetchCostItems()
    fetchResourceGroups()
    fetchResources()
  }, [portfolioItemId])

  const toggleExpand = (id: string) => {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, expanded: !row.expanded } : row)))
  }

  const getRowCostPerFte = (row: ResourceRow) =>
    getEffectiveFteCost(
      row.costPerFte,
      stakeholders.find((s) => s.id === row.stakeholderId),
    )

  // A resource's FTE cost is its stakeholder's FTE cost per year: editing it here
  // updates the stakeholder (and every resource they staff)
  const updateStakeholderFteCost = (stakeholderId: string, value: number | null) => {
    onStakeholderFteCostChange?.(stakeholderId, value)
    setRows((prev) =>
      prev.map((r) => (r.type === "resource" && r.stakeholderId === stakeholderId ? { ...r, costPerFte: value } : r)),
    )

    const timerKey = `stakeholder-${stakeholderId}-fte_cost`
    if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])
    updateTimerRef.current[timerKey] = setTimeout(async () => {
      await saveStakeholderFteCost(stakeholderId, value)
      delete updateTimerRef.current[timerKey]
    }, 500)
  }

  const updateRow = async (id: string, field: string, value: any) => {
    const row = rows.find((r) => r.id === id)

    if (row?.type === "resource" && field === "costPerFte" && row.stakeholderId) {
      updateStakeholderFteCost(row.stakeholderId, value)
      return
    }

    const previousRow = row && row.type === "resource" ? { ...row } : null

    // Selecting a stakeholder applies their FTE cost per year to the resource
    const stakeholderFteCost =
      row?.type === "resource" && field === "stakeholderId"
        ? stakeholders.find((s) => s.id === value)?.fte_cost_per_year
        : undefined
    const applyStakeholderFteCost = stakeholderFteCost != null

    setRows((prev) =>
      prev.map((row) =>
        row.id === id
          ? { ...row, [field]: value, ...(applyStakeholderFteCost ? { costPerFte: stakeholderFteCost } : {}) }
          : row,
      ),
    )

    if (row?.type === "resource-group") {
      const timerKey = `${id}-${field}`
      if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])

      updateTimerRef.current[timerKey] = setTimeout(async () => {
        const { error } = await db.from("resource_groups").update({ title: value }).eq("id", id)
        if (error) console.error("Error updating resource group:", error)
        delete updateTimerRef.current[timerKey]
      }, 500)
    }

    if (row?.type === "resource") {
      const timerKey = `${id}-${field}`
      if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])

      updateTimerRef.current[timerKey] = setTimeout(async () => {
        const updateData: any = {}
        if (field === "title") updateData.title = value
        if (field === "costPerFte") updateData.cost_per_fte = value
        if (field === "roleId") {
          updateData.role_id = value

          const resourceRow = rows.find((r) => r.id === id) as ResourceRow

          if (resourceRow?.stakeholderId && value) {
            // Remove old role from stakeholder if it exists
            if (previousRow?.roleId) {
              await db
                .from("stakeholder_roles")
                .delete()
                .eq("stakeholder_id", resourceRow.stakeholderId)
                .eq("role_id", previousRow.roleId)
            }

            // Check if stakeholder already has the new role
            const { data: existingRole } = await db
              .from("stakeholder_roles")
              .select("id")
              .eq("stakeholder_id", resourceRow.stakeholderId)
              .eq("role_id", value)
              .single()

            if (!existingRole) {
              // Add the new role
              const { error } = await db.from("stakeholder_roles").insert({
                stakeholder_id: resourceRow.stakeholderId,
                role_id: value,
              })

              if (!error) {
                toast({
                  title: "Role Updated",
                  description: "Stakeholder role has been updated",
                })
                if (onStakeholderUpdate) {
                  await onStakeholderUpdate()
                }
              }
            }
          }
        }
        if (field === "stakeholderId") {
          updateData.stakeholder_id = value
          if (applyStakeholderFteCost) updateData.cost_per_fte = stakeholderFteCost

          const resourceRow = rows.find((r) => r.id === id) as ResourceRow

          if (resourceRow?.roleId && value) {
            // Remove role from previous stakeholder if one was assigned
            if (previousRow?.stakeholderId && previousRow.stakeholderId !== value) {
              await db
                .from("stakeholder_roles")
                .delete()
                .eq("stakeholder_id", previousRow.stakeholderId)
                .eq("role_id", resourceRow.roleId)
            }

            // Check if new stakeholder already has this role
            const { data: existingRole } = await db
              .from("stakeholder_roles")
              .select("id")
              .eq("stakeholder_id", value)
              .eq("role_id", resourceRow.roleId)
              .single()

            if (!existingRole) {
              // Add the role to the new stakeholder
              const { error } = await db.from("stakeholder_roles").insert({
                stakeholder_id: value,
                role_id: resourceRow.roleId,
              })

              if (!error) {
                toast({
                  title: "Role Assigned",
                  description: "Role has been assigned to the selected stakeholder",
                })
                if (onStakeholderUpdate) {
                  await onStakeholderUpdate()
                }
              }
            }
          }
        }

        const { error } = await db.from("resources").update(updateData).eq("id", id)
        if (error) console.error("Error updating resource:", error)
        delete updateTimerRef.current[timerKey]
      }, 500)
    }

    if (row && row.type === "workpackage") {
      const timerKey = `${id}-${field}`
      if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])

      updateTimerRef.current[timerKey] = setTimeout(async () => {
        const updateData: any = {}
        if (field === "title") updateData.title = value
        if (field === "start") updateData.start_date = value
        if (field === "durationMonths") updateData.duration_months = value
        if (field === "progress") updateData.progress = value

        const { error } = await db.from("workpackages").update(updateData).eq("id", id)
        if (error) console.error("Error updating workpackage:", error)
        delete updateTimerRef.current[timerKey]
      }, 500)
    }

    if (row && row.type === "cost") {
      const timerKey = `${id}-${field}`
      if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])

      updateTimerRef.current[timerKey] = setTimeout(async () => {
        const updateData: any = {}
        if (field === "title") updateData.title = value
        if (field === "category") updateData.category = value

        const { error } = await db.from("cost_items").update(updateData).eq("id", id)
        if (error) console.error("Error updating cost item:", error)
        delete updateTimerRef.current[timerKey]
      }, 500)
    }
  }

  const addItem = async (parentId: string) => {
    if (parentId === "sec-resources") {
      const position = rows.filter((r) => r.type === "resource-group").length

      const { data, error } = await db
        .from("resource_groups")
        .insert({
          portfolio_item_id: portfolioItemId,
          title: "New Resource Group",
          position,
        })
        .select()
        .single()

      if (error) {
        console.error("Error creating resource group:", error)
        return
      }

      const newItem: ResourceGroupRow = {
        id: data.id,
        parentId: "sec-resources",
        type: "resource-group",
        title: data.title,
        position: data.position,
        expanded: true,
      }

      const parentIndex = rows.findIndex((r) => r.id === parentId)
      if (parentIndex === -1) return

      const newRows = [...rows]
      newRows.splice(parentIndex + 1, 0, newItem)
      setRows(newRows.map((r) => (r.id === parentId ? { ...r, expanded: true } : r)))
      return
    }

    if (rows.find((r) => r.id === parentId && r.type === "resource-group")) {
      const position = rows.filter((r) => r.type === "resource").length

      const { data, error } = await db
        .from("resources")
        .insert({
          portfolio_item_id: portfolioItemId,
          parent_id: parentId,
          title: "New Resource",
          monthly_fte: {},
          position,
        })
        .select()
        .single()

      if (error) {
        console.error("Error creating resource:", error)
        return
      }

      const newItem: ResourceRow = {
        id: data.id,
        parentId: parentId,
        type: "resource",
        title: data.title,
        roleId: null,
        stakeholderId: null,
        values: {},
        position: data.position,
        expanded: true,
      }

      const parentIndex = rows.findIndex((r) => r.id === parentId)
      if (parentIndex === -1) return

      const newRows = [...rows]
      newRows.splice(parentIndex + 1, 0, newItem)
      setRows(newRows.map((r) => (r.id === parentId ? { ...r, expanded: true } : r)))
      return
    }

    if (parentId === "sec-wp" || rows.find((r) => r.id === parentId && r.type === "workpackage")) {
      const position = rows.filter((r) => r.type === "workpackage").length

      const { data, error } = await db
        .from("workpackages")
        .insert({
          portfolio_item_id: portfolioItemId,
          parent_id: parentId === "sec-wp" ? null : parentId,
          title: "New Work Package",
          start_date: viewStart,
          duration_months: 3,
          progress: 0,
          position,
        })
        .select()
        .single()

      if (error) {
        console.error("Error creating workpackage:", error)
        return
      }

      const newItem: WorkPackage = {
        id: data.id,
        parentId: parentId,
        type: "workpackage",
        title: data.title,
        start: data.start_date,
        durationMonths: Number(data.duration_months),
        progress: data.progress,
        position: data.position,
        expanded: true,
      }

      const parentIndex = rows.findIndex((r) => r.id === parentId)
      if (parentIndex === -1) return

      const newRows = [...rows]
      newRows.splice(parentIndex + 1, 0, newItem)

      setRows(newRows.map((r) => (r.id === parentId ? { ...r, expanded: true } : r)))
    }

    if (
      parentId === "sec-costs" ||
      rows.find((r) => r.id === parentId && (r.type === "cost-group" || r.type === "cost"))
    ) {
      const position = rows.filter((r) => r.type === "cost").length

      const actualParentId = rows.find((r) => r.id === parentId && r.type === "cost") ? parentId : null

      const { data, error } = await db
        .from("cost_items")
        .insert({
          portfolio_item_id: portfolioItemId,
          parent_id: actualParentId,
          title: "New Cost Item",
          category: "Business",
          monthly_values: {},
          position,
        })
        .select()
        .single()

      if (error) {
        console.error("Error creating cost item:", error)
        return
      }

      const newItem: CostItem = {
        id: data.id,
        parentId: parentId,
        type: "cost",
        title: data.title,
        category: data.category,
        values: {},
        position: data.position,
        expanded: true,
      }

      const parentIndex = rows.findIndex((r) => r.id === parentId)
      if (parentIndex === -1) return

      const newRows = [...rows]
      newRows.splice(parentIndex + 1, 0, newItem)

      setRows(newRows.map((r) => (r.id === parentId ? { ...r, expanded: true } : r)))
    }
  }

  const deleteRow = async (id: string) => {
    const row = rows.find((r) => r.id === id)

    // Handle deleting resource groups
    if (row?.type === "resource-group") {
      const { error } = await db.from("resource_groups").delete().eq("id", id)
      if (error) {
        console.error("Error deleting resource group:", error)
        return
      }
    }

    // Handle deleting resources
    if (row?.type === "resource") {
      const { error } = await db.from("resources").delete().eq("id", id)
      if (error) {
        console.error("Error deleting resource:", error)
        return
      }
    }

    if (row?.type === "workpackage") {
      const { error } = await db.from("workpackages").delete().eq("id", id)

      if (error) {
        console.error("Error deleting workpackage:", error)
        return
      }
    }

    if (row?.type === "cost") {
      const { error } = await db.from("cost_items").delete().eq("id", id)

      if (error) {
        console.error("Error deleting cost item:", error)
        return
      }
    }

    setRows((prev) => prev.filter((r) => r.id !== id && r.parentId !== id))
  }

  const updateValue = (id: string, monthKey: string, value: number | null) => {
  
  let updatedValues: Record<string, number | null> = {}
  
  setRows((prev) =>
  prev.map((row) => {
  if (row.id === id && (row.type === "resource" || row.type === "cost")) {
  const newValues = { ...row.values, [monthKey]: value }
  updatedValues = newValues
  return { ...row, values: newValues }
  }
  return row
  }),
  )
  
  const row = rows.find((r) => r.id === id)
  
  if (row?.type === "resource") {
  const timerKey = `${id}-value-${monthKey}`
  if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])
  
  updateTimerRef.current[timerKey] = setTimeout(async () => {
  const { error } = await db.from("resources").update({ monthly_fte: updatedValues }).eq("id", id)
  if (error) console.error("Error updating resource FTE:", error)
  delete updateTimerRef.current[timerKey]
  }, 500)
  }

    if (row?.type === "cost") {
      const timerKey = `${id}-value-${monthKey}`
      if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])

      updateTimerRef.current[timerKey] = setTimeout(async () => {
        const { error } = await db.from("cost_items").update({ monthly_values: updatedValues }).eq("id", id)
        if (error) console.error("Error updating cost item values:", error)
        delete updateTimerRef.current[timerKey]
      }, 500)
    }
  }

  // Sync scrolling

  const months = useMemo(() => generateTimelineMonths(viewStart, viewEnd), [viewStart, viewEnd])
  const totalWidth = months.length * columnWidth

  const rowsWithCalculatedDates = useMemo(() => {
    return rows.map((row) => {
      if (row.type === "workpackage" && hasChildren(row.id, rows)) {
        const calculated = getCalculatedDates(row.id, rows)
        if (calculated) {
          return { ...row, start: calculated.start, durationMonths: calculated.durationMonths }
        }
      }
      return row
    })
  }, [rows])

  const visibleRows = useMemo(() => {
    const childrenMap = new Map<string | null, Row[]>()
    rowsWithCalculatedDates.forEach((r) => {
      const pid = r.parentId
      if (!childrenMap.has(pid)) childrenMap.set(pid, [])
      childrenMap.get(pid)!.push(r)
    })

    const result: { row: Row; level: number }[] = []

    const traverse = (pid: string | null, level: number) => {
      const children = childrenMap.get(pid)
      if (!children) return

      children.forEach((child) => {
        result.push({ row: child, level })
        if (child.expanded) {
          traverse(child.id, level + 1)
        }
      })
    }

    traverse(null, 0)
    return result
  }, [rowsWithCalculatedDates])

  const getResourceAssignments = useMemo(() => {
    const assignments: Record<string, string[]> = {} // stakeholderId -> [roleId, roleId, ...]

    rows.forEach((row) => {
      if (row.type === "resource" && row.stakeholderId && row.roleId) {
        if (!assignments[row.stakeholderId]) {
          assignments[row.stakeholderId] = []
        }
        // Avoid duplicate role entries for the same stakeholder
        if (!assignments[row.stakeholderId].includes(row.roleId)) {
          assignments[row.stakeholderId].push(row.roleId)
        }
      }
    })

    return assignments
  }, [rows])

  const isRoleAssignedToStakeholder = (stakeholderId: string, roleId: string): boolean => {
    return getResourceAssignments[stakeholderId]?.includes(roleId) || false
  }

  const hasStakeholderRoleAssignment = (stakeholderId: string, roleId: string): boolean => {
    return rows.some((r) => r.type === "resource" && r.stakeholderId === stakeholderId && r.roleId === roleId)
  }

  const getResourceGroupFTEByCategory = (groupId: string, monthKey: string): { business: number; it: number } => {
    const children = rows.filter((r) => r.type === "resource" && r.parentId === groupId) as ResourceRow[]

    let business = 0
    let it = 0

    children.forEach((child) => {
      const fte = child.values[monthKey] || 0
      if (child.roleId) {
        const role = roles.find((r) => r.id === child.roleId)
        if (role?.category === "IT") {
          it += fte
        } else {
          business += fte
        }
      }
    })

    return { business, it }
  }

  const getResourceGroupCostsByCategory = (groupId: string, monthKey: string): { business: number; it: number } => {
    const children = rows.filter((r) => r.type === "resource" && r.parentId === groupId) as ResourceRow[]

    let business = 0
    let it = 0

    children.forEach((child) => {
      const fte = child.values[monthKey] || 0
      const costPerFte = getRowCostPerFte(child)
      const monthlyCost = costPerFte ? fte * (costPerFte / 12) : 0
      if (child.roleId) {
        const role = roles.find((r) => r.id === child.roleId)
        if (role?.category === "IT") {
          it += monthlyCost
        } else {
          business += monthlyCost
        }
      }
    })

    return { business, it }
  }

  const getCostItemsByCategory = (parentId: string, monthKey: string, allRows: Row[]): { business: number; it: number } => {
    const children = allRows.filter((r) => r.type === "cost" && r.parentId === parentId) as CostItem[]
    let business = 0
    let it = 0
    children.forEach((child) => {
      const v = Number(child.values[monthKey] || 0)
      if (child.category === "IT") it += v
      else business += v
      // recurse into nested cost children
      const nested = getCostItemsByCategory(child.id, monthKey, allRows)
      it += nested.it
      business += nested.business
    })
    return { business, it }
  }

  const formatCostShort = (cost: number): string => {
    if (cost === 0) return ""
    if (cost >= 1000) {
      return `${Math.round(cost / 1000)}k €`
    }
    return `${Math.round(cost)} €`
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[800px] bg-background">
        <p className="text-muted-foreground">Loading roadmap...</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[800px] bg-background text-foreground overflow-hidden font-sans">
      {/* Top Bar with Date Range */}
      <div className="flex justify-end gap-3 px-4 py-3 border-b border-border shadow-sm items-center relative z-30 bg-secondary">
        {/* Controlling toggle: hides money-related figures for resources when off */}
        <div className="flex items-center gap-2 bg-primary-foreground px-3 py-2 rounded-md border border-border shadow-sm">
          <Coins className="w-4 h-4 text-muted-foreground" />
          <Label htmlFor="controlling-toggle" className="text-xs font-normal cursor-pointer select-none">
            Controlling
          </Label>
          <button
            id="controlling-toggle"
            type="button"
            role="switch"
            aria-checked={controllingEnabled}
            onClick={() => setControllingEnabled((v) => !v)}
            className={cn(
              "flex h-6 w-16 shrink-0 items-center rounded-full p-0.5 transition-colors",
              controllingEnabled ? "bg-primary justify-end" : "bg-input justify-start",
            )}
          >
            <span
              className={cn(
                "inline-flex h-5 min-w-[26px] items-center justify-center rounded-full bg-background px-2 text-[10px] font-semibold shadow select-none",
                controllingEnabled ? "text-primary" : "text-muted-foreground",
              )}
            >
              {controllingEnabled ? "On" : "Off"}
            </span>
          </button>
        </div>
        <div className="flex items-center gap-2 bg-primary-foreground p-1 rounded-md border border-border shadow-sm">
          <div className="w-9 h-9 bg-gradient-to-br from-slate-700 to-slate-900 rounded-lg shadow-inner flex justify-center text-white ring-1 ring-inset ring-black/10 items-center">
            <CalendarIcon className="w-5 h-5" />
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="h-8 w-auto min-w-[130px] justify-start text-left font-normal text-xs border-none shadow-none bg-transparent hover:bg-accent"
              >
                {viewStart ? format(parseISO(viewStart), "PPP") : <span>Start date</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 z-50" align="start">
              <Calendar
                mode="single"
                selected={viewStart ? parseISO(viewStart) : undefined}
                onSelect={(date) => setViewStart(date ? format(date, "yyyy-MM-dd") : defaultViewRange().start)}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          <span className="text-muted-foreground/50">→</span>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="h-8 w-auto min-w-[130px] justify-start text-left font-normal text-xs border-none shadow-none bg-transparent hover:bg-accent"
              >
                {viewEnd ? format(parseISO(viewEnd), "PPP") : <span>End date</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 z-50" align="start">
              <Calendar
                mode="single"
                selected={viewEnd ? parseISO(viewEnd) : undefined}
                onSelect={(date) => setViewEnd(date ? format(date, "yyyy-MM-dd") : defaultViewRange().end)}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Panel: Tree Table */}
        <div
          ref={leftPanelRef}
          className="flex-shrink-0 w-[440px] flex flex-col border-r border-border bg-card shadow-md overflow-y-auto"
          style={{ scrollbarWidth: "none" }}
        >
          {/* Header */}
          <div className="sticky top-0 z-20 h-10 border-b border-border flex items-center backdrop-blur-sm font-semibold text-xs text-muted-foreground select-none bg-primary-foreground pt-8">
            <div className="w-64 pl-4 h-10">Item</div>
            <div className="w-44 h-10 px-2 text-center border-l border-border/50">Details</div>
          </div>

          {/* Rows */}
          <div className="pb-10">
            {visibleRows.map(({ row, level }) => (
              <div
                key={row.id}
                className={cn(
                  "h-10 border-b border-border flex items-center hover:bg-accent/30 group transition-colors text-sm relative",
                  row.type === "section" ? "bg-card font-bold text-foreground" : "",
                  row.type === "workpackage" ? "bg-card" : "",
                )}
              >
                {/* Indentation Lines */}
                {level > 0 && row.type !== "section" && (
                  <div
                    className="absolute left-0 top-0 bottom-0 border-l border-dashed border-border/60"
                    style={{ left: `${level * 16 + 12}px` }}
                  />
                )}

                {/* Tree Column */}
                <div
                  className="w-64 flex items-center min-w-0 pr-2"
                  style={{
                    paddingLeft: `${(row.type === "section" ? 0 : level) * 16 + 12}px`,
                  }}
                >
                  {/* Expand Toggle */}
                  {((row.type === "workpackage" && hasChildren(row.id, rows)) ||
                    (row.type === "resource-group" &&
                      rows.some((r) => r.type === "resource" && r.parentId === row.id)) ||
                    (row.type === "cost" && hasCostChildren(row.id, rows)) ||
                    row.type === "section") && (
                    <button
                      onClick={() => toggleExpand(row.id)}
                      className={cn(
                        "w-5 h-5 flex items-center justify-center rounded hover:bg-muted/80 mr-1.5 text-muted-foreground/70 transition-transform duration-200",
                        row.expanded ? "rotate-0" : "-rotate-90",
                      )}
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {/* Add spacing when no arrow to maintain alignment */}
                  {!(
                    (row.type === "workpackage" && hasChildren(row.id, rows)) ||
                    (row.type === "resource-group" &&
                      rows.some((r) => r.type === "resource" && r.parentId === row.id)) ||
                    (row.type === "cost" && hasCostChildren(row.id, rows)) ||
                    row.type === "section"
                  ) && <div className="w-5 mr-1.5" />}

                  {/* Icon */}
                  <span className="mr-2.5 flex-shrink-0">
                    {row.type === "section" && <Layers className="w-4 h-4 text-indigo-500" />}
                    {row.type === "workpackage" && <Briefcase className="w-3.5 h-3.5 text-indigo-400" />}
                    {row.type === "resource-group" && <Users className="w-3.5 h-3.5 text-emerald-400" />}
                    {row.type === "resource" && null}
                  </span>

                  {/* Title Input */}
                  {row.type === "section" ? (
                    <span className="text-sm uppercase tracking-wider">{row.title}</span>
                  ) : row.type === "resource" ? (
                    <div className="flex-1 min-w-0">
                      <Select
                        value={row.stakeholderId || ""}
                        onValueChange={(val) => updateRow(row.id, "stakeholderId", val)}
                      >
                        <SelectTrigger className="!h-6 !w-full py-0 text-[9px] border-border/50 bg-background flex-1 px-1">
                          <Users className="h-2.5 w-2.5 text-muted-foreground flex-shrink-0" />
                          <span className="flex-1 truncate text-left">
                            {row.stakeholderId
                              ? (stakeholders.find((s) => s.id === row.stakeholderId)?.name ?? "Stakeholder")
                              : <span className="text-muted-foreground">Stakeholder</span>}
                          </span>
                        </SelectTrigger>
                        <SelectContent>
                          {stakeholders
                            .filter((stakeholder) => {
                              // If no role is selected, show all stakeholders
                              if (!row.roleId) return true

                              // If this stakeholder is currently selected, always show them
                              if (stakeholder.id === row.stakeholderId) return true

                              // Otherwise, only show stakeholders who don't already have this role assigned
                              return !hasStakeholderRoleAssignment(stakeholder.id, row.roleId)
                            })
                            .map((stakeholder) => {
                              const hasSelectedRole = row.roleId && stakeholder.roles?.some((r) => r.id === row.roleId)
                              return (
                                <SelectItem key={stakeholder.id} value={stakeholder.id} className="text-xs">
                                  {stakeholder.name}
                                  {hasSelectedRole && (
                                    <span className="ml-2 text-[10px] text-muted-foreground">(has role)</span>
                                  )}
                                </SelectItem>
                              )
                            })}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : row.type === "workpackage" || row.type === "resource-group" || row.type === "cost" ? (
                    <input
                      className="bg-transparent border-none focus:outline-none focus:ring-0 w-full truncate text-foreground placeholder:text-muted-foreground/40 font-medium hover:bg-accent/10 rounded px-1 -mx-1 transition-colors"
                      value={row.title}
                      onChange={(e) => updateRow(row.id, "title", e.target.value)}
                      placeholder={`${row.type.charAt(0).toUpperCase() + row.type.slice(1)} name...`}
                    />
                  ) : (
                    <span className="text-sm truncate">{(row as any).title || (row as any).name || ""}</span>
                  )}

                  {/* Row Actions */}
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity ml-auto">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 rounded-sm text-muted-foreground hover:text-foreground"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {(row.type === "section" && row.id === "sec-wp") || row.type === "workpackage" ? (
                          <DropdownMenuItem onClick={() => addItem(row.id)}>
                            <Plus className="w-3.5 h-3.5 mr-2" /> Add Work Package
                          </DropdownMenuItem>
                        ) : null}

                        {row.type === "section" && row.id === "sec-resources" ? (
                          <DropdownMenuItem onClick={() => addItem(row.id)}>
                            <Plus className="w-3.5 h-3.5 mr-2" /> Add Resource Group
                          </DropdownMenuItem>
                        ) : null}

                        {row.type === "resource-group" ? (
                          <DropdownMenuItem onClick={() => addItem(row.id)}>
                            <Plus className="w-3.5 h-3.5 mr-2" /> Add Resource
                          </DropdownMenuItem>
                        ) : null}

                        {(row.type === "section" && row.id === "sec-costs") ||
                        row.type === "cost-group" ||
                        row.type === "cost" ? (
                          <DropdownMenuItem onClick={() => addItem(row.id)}>
                            <Plus className="w-3.5 h-3.5 mr-2" /> Add Cost Item
                          </DropdownMenuItem>
                        ) : null}

                        {row.type !== "section" && row.type !== "cost-group" && (
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => deleteRow(row.id)}
                          >
                            <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                {/* Detail Columns */}
                <div className="w-44 border-l border-border/40 h-full flex items-center bg-muted/5">
                  {row.type === "workpackage" && (
                    <div className="flex w-full px-1 gap-1 items-center">
                      {/* Start Date field */}
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            className={cn(
                              "inline-flex items-center gap-0.5 rounded border border-border/50 bg-background px-1 h-6 cursor-pointer flex-1 text-left",
                              hasChildren(row.id, rows) && "opacity-50 cursor-not-allowed pointer-events-none",
                            )}
                          >
                            <CalendarIcon className="h-2.5 w-2.5 text-muted-foreground flex-shrink-0" />
                            <span className="text-[9px] flex-1 truncate text-right">
                              {row.start && isValid(parseISO(row.start)) ? format(parseISO(row.start), "dd.MM.yyyy") : "—"}
                            </span>
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={row.start && isValid(parseISO(row.start)) ? parseISO(row.start) : undefined}
                            defaultMonth={row.start && isValid(parseISO(row.start)) ? parseISO(row.start) : undefined}
                            onSelect={(date) => date && updateRow(row.id, "start", format(date, "yyyy-MM-dd"))}
                            classNames={{
                              today: "bg-blue-100 text-blue-700 rounded-md dark:bg-blue-950 dark:text-blue-300",
                            }}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                      {/* Length field */}
                      <label className={cn(
                        "flex items-center gap-0.5 rounded border border-border/50 bg-background px-1 h-6 cursor-pointer flex-1 min-w-0",
                        hasChildren(row.id, rows) && "opacity-50 cursor-not-allowed",
                      )}>
                        <Timer className="h-2.5 w-2.5 text-muted-foreground flex-shrink-0" />
                        <span className="flex-1" />
                        <Input
                          type="number"
                          className="h-4 w-6 shrink-0 !text-[9px] border-none bg-transparent px-0 text-right shadow-none focus-visible:ring-0"
                          value={row.durationMonths}
                          onChange={(e) => updateRow(row.id, "durationMonths", Number.parseFloat(e.target.value))}
                          disabled={hasChildren(row.id, rows)}
                        />
                        <span className="text-[9px] text-muted-foreground flex-shrink-0">mo</span>
                      </label>
                    </div>
                  )}
                  {row.type === "resource-group" && (
                    <div className="px-2 text-[10px] text-muted-foreground text-center w-full">Resource Group</div>
                  )}
                  {row.type === "resource" && (
                    <div className="px-1 w-full flex flex-row gap-1">
                      <Select value={row.roleId || ""} onValueChange={(val) => updateRow(row.id, "roleId", val)}>
                        <SelectTrigger className="!h-6 !w-0 py-0 text-[9px] border-border/50 bg-background flex-1 basis-1/2 px-1">
                          <Briefcase className="h-2.5 w-2.5 text-muted-foreground flex-shrink-0" />
                          <SelectValue placeholder="Role" />
                        </SelectTrigger>
                        <SelectContent>
                          {roles
                            .filter((role) => {
                              if (!row.stakeholderId) return true
                              if (role.id === row.roleId) return true
                              return !isRoleAssignedToStakeholder(row.stakeholderId, role.id)
                            })
                            .map((role) => (
                              <SelectItem key={role.id} value={role.id} className="text-[10px]">
                                {role.title}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      {controllingEnabled && (
                        <div className="flex items-center gap-0.5 rounded border border-border/50 bg-background px-1 h-6 flex-1 basis-1/2 min-w-0">
                          <Coins className="h-2.5 w-2.5 text-muted-foreground flex-shrink-0" />
                          <Input
                            type="number"
                            placeholder="Cost/FTE"
                            title={row.stakeholderId ? "FTE cost per year of this stakeholder (changes it for the stakeholder)" : "Cost per FTE per year"}
                            className="h-4 w-full !text-[9px] border-none bg-transparent px-0 text-right shadow-none focus-visible:ring-0"
                            value={getRowCostPerFte(row) ?? ""}
                            onChange={(e) => updateRow(row.id, "costPerFte", e.target.value ? parseFloat(e.target.value) : null)}
                          />
                        </div>
                      )}
                    </div>
                  )}
                  {row.type === "cost-group" && (
                    <div className="px-2 text-[10px] text-muted-foreground text-center w-full">Category</div>
                  )}
                  {row.type === "cost" && (
                    <div className="px-1 w-full flex items-center">
                      {hasCostChildren(row.id, rows) ? (
                        <div className="text-[10px] text-muted-foreground">Mixed</div>
                      ) : (
                        <Select
                          value={row.category}
                          onValueChange={(val) => updateRow(row.id, "category", val as "Business" | "IT")}
                        >
                          <SelectTrigger className="!h-6 !w-0 py-0 text-[9px] border-border/50 bg-background flex-1 px-1">
                            <Building2 className="h-2.5 w-2.5 text-muted-foreground flex-shrink-0" />
                            <SelectValue placeholder="Category" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Business" className="text-[10px]">
                              Business
                            </SelectItem>
                            <SelectItem value="IT" className="text-[10px]">
                              IT
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Panel: Timeline Grid */}
        <div ref={rightPanelRef} className="flex-1 overflow-x-auto overflow-y-auto bg-secondary/30 relative">
          <div style={{ width: totalWidth }}>
            <div className="sticky top-0 z-20">
              <TimelineHeader months={months} cellWidth={columnWidth} />
            </div>

            <div className="pb-10">
              {visibleRows.map(({ row }) => (
                <div
                  key={row.id}
                  className={cn(
                    "h-10 border-b border-border/40 flex relative",
                    row.type === "section" ? "bg-muted/20" : "bg-transparent",
                  )}
                  style={{ width: totalWidth }}
                >
                  {/* Background Grid Lines */}
                  <div className="absolute inset-0 flex pointer-events-none">
                    {months.map((m, i) => (
                      <div key={i} className="h-full border-r border-border/30" style={{ width: columnWidth }} />
                    ))}
                  </div>

                  {/* Content */}
                  <div className="relative z-10 w-full h-full">
                    {row.type === "workpackage" && <WorkPackageBar row={row} months={months} cellWidth={columnWidth} />}

                    {row.type === "resource-group" && (
                      <div className="flex h-full">
                        {months.map((month) => {
                          const monthKey = getMonthKey(month)
                          const { business, it } = getResourceGroupFTEByCategory(row.id, monthKey)
                          const costs = getResourceGroupCostsByCategory(row.id, monthKey)
                          const total = business + it

                          return (
                            <div
                              key={monthKey}
                              className="h-full flex flex-col items-center justify-center border-r border-border/20 px-1"
                              style={{ width: columnWidth }}
                            >
                              {total > 0 ? (
                                <div className="text-[9px] text-center space-y-0.5 font-medium">
                                  {business > 0 && (
                                    <div className="text-blue-600">
                                      B: {business.toFixed(1)} {controllingEnabled && costs.business > 0 && `(${formatCostShort(costs.business)})`}
                                    </div>
                                  )}
                                  {it > 0 && (
                                    <div className="text-purple-600">
                                      IT: {it.toFixed(1)} {controllingEnabled && costs.it > 0 && `(${formatCostShort(costs.it)})`}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {row.type === "resource" && (
                      <div className="flex h-full">
                        {months.map((month) => {
                          const monthKey = getMonthKey(month)
                          const val = row.values[monthKey]
                          const hasRole = row.roleId !== null && row.roleId !== ""
                          const costPerFte = getRowCostPerFte(row)
                          const calculatedCost = val && costPerFte ? val * (costPerFte / 12) : null
                          return (
                            <div
                              key={monthKey}
                              className={cn(
                                "h-full flex flex-col items-center justify-center border-r border-border/20",
                                hasRole ? "hover:bg-accent/20 group" : "opacity-40 cursor-not-allowed",
                              )}
                              style={{ width: columnWidth }}
                            >
                              <div className={cn("flex items-center w-full px-0.5 gap-0.5 rounded border border-transparent group-hover:border-border/50 transition-colors", !hasRole && "pointer-events-none")}>
                                <button
                                  type="button"
                                  disabled={!hasRole}
                                  className="text-[9px] text-muted-foreground hover:text-foreground leading-none w-3 flex-shrink-0 disabled:opacity-30"
                                  onClick={() => updateValue(row.id, monthKey, Math.round((Number(val ?? 0) - 0.1) * 10) / 10)}
                                >−</button>
                                <input
                                  type="number"
                                  step="0.1"
                                  disabled={!hasRole}
                                  className={cn(
                                    "flex-1 min-w-0 h-5 text-[10px] text-center bg-muted/40 border border-border/50 rounded focus:outline-none focus:ring-1 focus:ring-primary/50 focus:bg-card",
                                    !hasRole && "cursor-not-allowed",
                                  )}
                                  value={val ?? ""}
                                  placeholder="-"
                                  onChange={(e) => {
                                    const newVal = e.target.value === "" ? null : Number.parseFloat(e.target.value)
                                    updateValue(row.id, monthKey, newVal)
                                  }}
                                />
                                <button
                                  type="button"
                                  disabled={!hasRole}
                                  className="text-[9px] text-muted-foreground hover:text-foreground leading-none w-3 flex-shrink-0 disabled:opacity-30"
                                  onClick={() => updateValue(row.id, monthKey, Math.round((Number(val ?? 0) + 0.1) * 10) / 10)}
                                >+</button>
                              </div>
                              {controllingEnabled && calculatedCost !== null && (
                                <div className="text-[9px] text-muted-foreground font-medium">
                                  ${calculatedCost.toFixed(0)}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {row.type === "cost" && (
                      <div className="flex h-full">
                        {months.map((month) => {
                          const monthKey = getMonthKey(month)
                          const hasChildren = hasCostChildren(row.id, rows)
                          const val = hasChildren ? getChildrenSum(row.id, monthKey, rows) : row.values[monthKey]

                          return (
                            <div
                              key={monthKey}
                              className={cn(
                                "h-full flex items-center justify-center border-r border-border/20",
                                !hasChildren && "hover:bg-accent/20 group",
                              )}
                              style={{ width: columnWidth }}
                            >
                              {hasChildren ? (
                                (() => {
                                  const { business, it } = getCostItemsByCategory(row.id, monthKey, rows)
                                  const total = business + it
                                  return total > 0 ? (
                                    <div className="text-[9px] text-center space-y-0.5 font-medium px-1">
                                      {business > 0 && <div className="text-blue-600">B: {formatCostShort(business)}</div>}
                                      {it > 0 && <div className="text-purple-600">IT: {formatCostShort(it)}</div>}
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground text-[10px]">-</span>
                                  )
                                })()
                              ) : (
                                <div className="flex items-center w-full px-0.5 gap-0.5 rounded border border-transparent group-hover:border-border/50 transition-colors">
                                  <button
                                    type="button"
                                    className="text-[9px] text-muted-foreground hover:text-foreground leading-none w-3 flex-shrink-0"
                                    onClick={() => updateValue(row.id, monthKey, Math.max(0, Math.round((Number(val ?? 0) - 1) * 10) / 10))}
                                  >−</button>
                                  <input
                                    type="number"
                                    className="flex-1 min-w-0 h-5 text-[10px] text-center bg-muted/40 border border-border/50 rounded focus:outline-none focus:ring-1 focus:ring-primary/50 focus:bg-card"
                                    value={val ?? ""}
                                    placeholder="-"
                                    onChange={(e) => {
                                      const newVal = e.target.value === "" ? null : Number.parseFloat(e.target.value)
                                      updateValue(row.id, monthKey, newVal)
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="text-[9px] text-muted-foreground hover:text-foreground leading-none w-3 flex-shrink-0"
                                    onClick={() => updateValue(row.id, monthKey, Math.round((Number(val ?? 0) + 1) * 10) / 10)}
                                  >+</button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
