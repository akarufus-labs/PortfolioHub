"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { ChevronRight, ChevronDown, Coins } from "lucide-react"
import { createClient } from "@/lib/db/client"
import { getEffectiveFteCost, saveStakeholderFteCost } from "@/lib/stakeholder-fte-cost"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

type ControllingViewProps = {
  portfolioItemId: string
  roles: { id: string; title: string; category: "Business" | "IT" }[]
  // Lets the parent keep its stakeholder list (Stakeholders and Roadmap tabs) in sync
  onStakeholderFteCostChange?: (stakeholderId: string, fteCostPerYear: number | null) => void
}

type ResourceData = {
  id: string
  title: string
  role_id: string | null
  stakeholder_id: string | null
  cost_per_fte: number | null
  monthly_fte: Record<string, number | null>
}

type StakeholderData = {
  id: string
  name: string
  type: "internal" | "external"
  fte_cost_per_year: number | null
}

type CostItemData = {
  id: string
  title: string
  category: "Business" | "IT" | null
  monthly_values: Record<string, number | null>
  parent_id: string | null
}

// One row in the breakdown table; children render underneath when expanded
type BreakdownRow = {
  key: string
  label: string
  level: number
  values: number[]
  // Optional FTE per year, shown as a small line under the cost (resource leaf rows)
  fteValues?: number[]
  // Optional badge shown subtly next to the label (e.g. the resource's role)
  badge?: string
  // Set on resource leaf rows to render an inline, editable price per FTE per year
  resourceId?: string
  stakeholderId?: string | null
  costPerFte?: number | null
  labelClassName?: string
  rowClassName?: string
  children?: BreakdownRow[]
}

const INDENT_CLASSES = ["", "pl-8", "pl-14", "pl-20"]

export default function ControllingView({ portfolioItemId, roles, onStakeholderFteCostChange }: ControllingViewProps) {
  const [resources, setResources] = useState<ResourceData[]>([])
  const [stakeholders, setStakeholders] = useState<StakeholderData[]>([])
  const [costItems, setCostItems] = useState<CostItemData[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const updateTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const getResourceCostPerFte = (resource: ResourceData) =>
    getEffectiveFteCost(
      resource.cost_per_fte,
      stakeholders.find((s) => s.id === resource.stakeholder_id),
    )

  // A resource's price per FTE per year is its stakeholder's FTE cost per year, so an
  // edit here updates the stakeholder (and every resource they staff). Local state
  // updates immediately so all yearly totals recompute live; the DB write is debounced.
  const updateStakeholderFteCost = (stakeholderId: string, value: number | null) => {
    onStakeholderFteCostChange?.(stakeholderId, value)
    setStakeholders((prev) => prev.map((s) => (s.id === stakeholderId ? { ...s, fte_cost_per_year: value } : s)))
    setResources((prev) => prev.map((r) => (r.stakeholder_id === stakeholderId ? { ...r, cost_per_fte: value } : r)))

    const timerKey = `stakeholder-${stakeholderId}-fte_cost`
    if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])
    updateTimerRef.current[timerKey] = setTimeout(async () => {
      await saveStakeholderFteCost(stakeholderId, value)
      delete updateTimerRef.current[timerKey]
    }, 500)
  }

  // Resources without a stakeholder keep their own price per FTE
  const updateResourceCostPerFte = (resourceId: string, value: number | null) => {
    setResources((prev) =>
      prev.map((r) => (r.id === resourceId ? { ...r, cost_per_fte: value } : r)),
    )

    const timerKey = `${resourceId}-cost_per_fte`
    if (updateTimerRef.current[timerKey]) clearTimeout(updateTimerRef.current[timerKey])
    updateTimerRef.current[timerKey] = setTimeout(async () => {
      const db = createClient()
      const { error } = await db
        .from("resources")
        .update({ cost_per_fte: value })
        .eq("id", resourceId)
      if (error) console.error("Error updating resource cost_per_fte:", error)
      delete updateTimerRef.current[timerKey]
    }, 500)
  }

  useEffect(() => {
    const fetchData = async () => {
      const db = createClient()

      // Fetch resources
      const { data: resourcesData } = await db
        .from("resources")
        .select("id, title, role_id, stakeholder_id, cost_per_fte, monthly_fte")
        .eq("portfolio_item_id", portfolioItemId)

      // Fetch stakeholders (display names + internal/external split)
      const { data: stakeholdersData } = await db
        .from("stakeholders")
        .select("id, name, type, fte_cost_per_year")
        .eq("portfolio_item_id", portfolioItemId)

      // Fetch cost items
      const { data: costItemsData } = await db
        .from("cost_items")
        .select("id, title, category, monthly_values, parent_id")
        .eq("portfolio_item_id", portfolioItemId)

      if (resourcesData) setResources(resourcesData)
      if (stakeholdersData) setStakeholders(stakeholdersData)
      if (costItemsData) setCostItems(costItemsData)
      setIsLoading(false)
    }

    fetchData()
  }, [portfolioItemId])

  // Get all years that have data
  const getAllYears = (): number[] => {
    const years = new Set<number>()

    resources.forEach((resource) => {
      if (resource.monthly_fte) {
        Object.keys(resource.monthly_fte).forEach((monthKey) => {
          const year = parseInt(monthKey.split("-")[0])
          if (!isNaN(year)) years.add(year)
        })
      }
    })

    costItems.forEach((item) => {
      if (item.monthly_values) {
        Object.keys(item.monthly_values).forEach((monthKey) => {
          const year = parseInt(monthKey.split("-")[0])
          if (!isNaN(year)) years.add(year)
        })
      }
    })

    return Array.from(years).sort()
  }

  // Calculate cost and average FTE for a resource in a specific year
  const getResourceYearData = (resource: ResourceData, year: number): { fte: number; cost: number } => {
    let totalFte = 0
    let totalCost = 0

    if (resource.monthly_fte) {
      Object.entries(resource.monthly_fte).forEach(([monthKey, fte]) => {
        const monthYear = parseInt(monthKey.split("-")[0])
        if (monthYear === year && fte) {
          totalFte += fte
          const costPerFte = getResourceCostPerFte(resource)
          if (costPerFte) {
            totalCost += fte * (costPerFte / 12)
          }
        }
      })
    }

    return { fte: totalFte / 12, cost: totalCost }
  }

  // Calculate cost for a cost item in a specific year
  const getCostItemYearCost = (item: CostItemData, year: number): number => {
    let totalCost = 0

    if (item.monthly_values) {
      Object.entries(item.monthly_values).forEach(([monthKey, cost]) => {
        const monthYear = parseInt(monthKey.split("-")[0])
        if (monthYear === year && cost) {
          totalCost += cost
        }
      })
    }

    return totalCost
  }

  // Only leaf cost items carry values; parents are just group labels
  const leafCostItems = costItems.filter((item) => {
    const hasChildren = costItems.some((c) => c.parent_id === item.id)
    return !hasChildren && item.parent_id !== null
  })

  const years = getAllYears()

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount)
  }

  // Internal/external is a property of the stakeholder; unassigned resources count as internal
  const getResourceType = (resource: ResourceData): "internal" | "external" =>
    stakeholders.find((s) => s.id === resource.stakeholder_id)?.type ?? "internal"

  // Calculate totals per year with full category + type breakdown
  const calculateYearTotals = (year: number) => {
    let resourceBusinessTotal = 0, resourceBusinessInternal = 0, resourceBusinessExternal = 0
    let resourceITTotal = 0, resourceITInternal = 0, resourceITExternal = 0
    let costItemBusinessTotal = 0
    let costItemITTotal = 0

    resources.forEach((resource) => {
      const { cost } = getResourceYearData(resource, year)
      const role = roles.find((r) => r.id === resource.role_id)
      const type = getResourceType(resource)
      if (role?.category === "Business") {
        resourceBusinessTotal += cost
        if (type === "internal") resourceBusinessInternal += cost
        else resourceBusinessExternal += cost
      } else if (role?.category === "IT") {
        resourceITTotal += cost
        if (type === "internal") resourceITInternal += cost
        else resourceITExternal += cost
      }
    })

    leafCostItems.forEach((item) => {
      const cost = getCostItemYearCost(item, year)
      if (item.category === "IT") costItemITTotal += cost
      else if (item.category === "Business") costItemBusinessTotal += cost
    })

    return {
      resourceBusinessTotal, resourceBusinessInternal, resourceBusinessExternal,
      resourceITTotal, resourceITInternal, resourceITExternal,
      resourceTotal: resourceBusinessTotal + resourceITTotal,
      costItemBusinessTotal, costItemITTotal,
      costItemTotal: costItemBusinessTotal + costItemITTotal,
      grandTotal: resourceBusinessTotal + resourceITTotal + costItemBusinessTotal + costItemITTotal,
      grandBusinessTotal: resourceBusinessTotal + costItemBusinessTotal,
      grandITTotal: resourceITTotal + costItemITTotal,
    }
  }

  const yearTotals = years.map((year) => calculateYearTotals(year))

  const formatFTE = (fte: number) => fte.toFixed(2)

  // Leaf rows: the actual resources of a given category + type, with cost and FTE per year
  const buildResourceLeafRows = (
    category: "Business" | "IT",
    type: "internal" | "external",
    labelClassName: string,
  ): BreakdownRow[] =>
    resources
      .filter((resource) => {
        const role = roles.find((r) => r.id === resource.role_id)
        return role?.category === category && getResourceType(resource) === type
      })
      .map((resource) => {
        const stakeholder = stakeholders.find((s) => s.id === resource.stakeholder_id)
        const role = roles.find((r) => r.id === resource.role_id)
        const yearData = years.map((year) => getResourceYearData(resource, year))
        return {
          key: `resource-${category}-${type}-${resource.id}`,
          label: stakeholder?.name || resource.title,
          badge: role?.title,
          resourceId: resource.id,
          stakeholderId: resource.stakeholder_id,
          costPerFte: getResourceCostPerFte(resource),
          level: 3,
          values: yearData.map((d) => d.cost),
          fteValues: yearData.map((d) => d.fte),
          labelClassName,
          rowClassName: "bg-muted/5 text-sm",
        }
      })
      .sort((a, b) => a.label.localeCompare(b.label))

  // Leaf rows: the actual cost items of a given category, with cost per year
  const buildCostItemLeafRows = (category: "Business" | "IT"): BreakdownRow[] =>
    leafCostItems
      .filter((item) => item.category === category)
      .map((item) => {
        const parent = costItems.find((c) => c.id === item.parent_id)
        return {
          key: `cost-item-${item.id}`,
          label: item.title,
          badge: parent?.title,
          level: 2,
          values: years.map((year) => getCostItemYearCost(item, year)),
          labelClassName: "text-muted-foreground",
          rowClassName: "bg-muted/5 text-sm",
        }
      })
      .sort((a, b) => a.label.localeCompare(b.label))

  // Row hierarchy: Total → Business / IT → Internal / External
  const breakdownRows: BreakdownRow[] = [
    {
      key: "resources",
      label: "Resources Total",
      level: 0,
      values: yearTotals.map((t) => t.resourceTotal),
      labelClassName: "font-semibold",
      children: [
        {
          key: "resources-business",
          label: "Business",
          level: 1,
          values: yearTotals.map((t) => t.resourceBusinessTotal),
          labelClassName: "text-blue-600",
          rowClassName: "bg-muted/10",
          children: [
            {
              key: "resources-business-internal",
              label: "Internal",
              level: 2,
              values: yearTotals.map((t) => t.resourceBusinessInternal),
              labelClassName: "text-blue-400",
              rowClassName: "bg-muted/5 text-sm",
              children: buildResourceLeafRows("Business", "internal", "text-muted-foreground"),
            },
            {
              key: "resources-business-external",
              label: "External",
              level: 2,
              values: yearTotals.map((t) => t.resourceBusinessExternal),
              labelClassName: "text-blue-400",
              rowClassName: "bg-muted/5 text-sm",
              children: buildResourceLeafRows("Business", "external", "text-muted-foreground"),
            },
          ],
        },
        {
          key: "resources-it",
          label: "IT",
          level: 1,
          values: yearTotals.map((t) => t.resourceITTotal),
          labelClassName: "text-purple-600",
          rowClassName: "bg-muted/10",
          children: [
            {
              key: "resources-it-internal",
              label: "Internal",
              level: 2,
              values: yearTotals.map((t) => t.resourceITInternal),
              labelClassName: "text-purple-400",
              rowClassName: "bg-muted/5 text-sm",
              children: buildResourceLeafRows("IT", "internal", "text-muted-foreground"),
            },
            {
              key: "resources-it-external",
              label: "External",
              level: 2,
              values: yearTotals.map((t) => t.resourceITExternal),
              labelClassName: "text-purple-400",
              rowClassName: "bg-muted/5 text-sm",
              children: buildResourceLeafRows("IT", "external", "text-muted-foreground"),
            },
          ],
        },
      ],
    },
    {
      key: "budget",
      label: "Budget & Costs Total",
      level: 0,
      values: yearTotals.map((t) => t.costItemTotal),
      labelClassName: "font-semibold",
      children: [
        {
          key: "budget-business",
          label: "Business",
          level: 1,
          values: yearTotals.map((t) => t.costItemBusinessTotal),
          labelClassName: "text-blue-600",
          rowClassName: "bg-muted/10",
          children: buildCostItemLeafRows("Business"),
        },
        {
          key: "budget-it",
          label: "IT",
          level: 1,
          values: yearTotals.map((t) => t.costItemITTotal),
          labelClassName: "text-purple-600",
          rowClassName: "bg-muted/10",
          children: buildCostItemLeafRows("IT"),
        },
      ],
    },
    {
      key: "grand",
      label: "Grand Total",
      level: 0,
      values: yearTotals.map((t) => t.grandTotal),
      labelClassName: "font-bold text-base",
      rowClassName: "bg-primary/10 border-t-2",
      children: [
        {
          key: "grand-business",
          label: "Business",
          level: 1,
          values: yearTotals.map((t) => t.grandBusinessTotal),
          labelClassName: "text-blue-600",
          rowClassName: "bg-primary/5",
        },
        {
          key: "grand-it",
          label: "IT",
          level: 1,
          values: yearTotals.map((t) => t.grandITTotal),
          labelClassName: "text-purple-600",
          rowClassName: "bg-primary/5",
        },
      ],
    },
  ]

  const renderBreakdownRows = (rows: BreakdownRow[]): ReactNode[] =>
    rows.flatMap((row) => {
      const isExpandable = !!row.children?.length
      const isExpanded = isExpandable && expandedRows.has(row.key)
      const chevronSize = row.level === 0 ? "h-3.5 w-3.5" : "h-3 w-3"

      const rendered: ReactNode[] = [
        <TableRow
          key={row.key}
          className={`${row.rowClassName ?? ""} ${isExpandable ? "cursor-pointer hover:bg-muted/40 select-none" : ""}`}
          onClick={isExpandable ? () => toggleRow(row.key) : undefined}
        >
          <TableCell className={`${INDENT_CLASSES[row.level]} ${row.labelClassName ?? ""}`}>
            <span className="flex items-center gap-1.5">
              {isExpandable ? (
                isExpanded
                  ? <ChevronDown className={`${chevronSize} text-muted-foreground shrink-0`} />
                  : <ChevronRight className={`${chevronSize} text-muted-foreground shrink-0`} />
              ) : (
                <span className="w-3 shrink-0" />
              )}
              {row.label}
              {row.badge && (
                <span className="text-xs px-1.5 py-0.5 rounded bg-secondary text-muted-foreground font-normal">
                  {row.badge}
                </span>
              )}
              {row.resourceId && (
                <span
                  className="ml-2 flex items-center gap-1 rounded border border-border/50 bg-background px-1.5 py-0.5 font-normal"
                  title={row.stakeholderId ? "FTE cost per year of this stakeholder (changes it for the stakeholder)" : "Price per FTE per year"}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Coins className="h-3 w-3 text-muted-foreground shrink-0" />
                  <Input
                    type="number"
                    placeholder="€/FTE/yr"
                    className="h-5 w-24 text-xs border-none bg-transparent px-0 shadow-none focus-visible:ring-0"
                    value={row.costPerFte ?? ""}
                    onChange={(e) => {
                      const value = e.target.value ? parseFloat(e.target.value) : null
                      if (row.stakeholderId) updateStakeholderFteCost(row.stakeholderId, value)
                      else updateResourceCostPerFte(row.resourceId!, value)
                    }}
                  />
                  <span className="text-[10px] text-muted-foreground shrink-0">€/FTE/yr</span>
                </span>
              )}
            </span>
          </TableCell>
          {row.values.map((value, i) => {
            const fte = row.fteValues?.[i] ?? 0
            return (
              <TableCell key={years[i]} className={`text-center ${row.labelClassName ?? ""}`}>
                {value > 0 || fte > 0 ? (
                  <div className="space-y-0.5">
                    <div>{value > 0 ? formatCurrency(value) : <span className="text-muted-foreground">-</span>}</div>
                    {fte > 0 && (
                      <div className="text-xs text-muted-foreground">{formatFTE(fte)} FTE</div>
                    )}
                  </div>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </TableCell>
            )
          })}
        </TableRow>,
      ]

      if (isExpanded) rendered.push(...renderBreakdownRows(row.children!))
      return rendered
    })

  if (isLoading) {
    return <div className="text-muted-foreground">Loading...</div>
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Grand Total</CardTitle>
        <CardDescription>Combined totals per year grouped by category</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[240px]">Category</TableHead>
                {years.map((year) => (
                  <TableHead key={year} className="text-center font-bold min-w-[110px]">
                    {year}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {years.length === 0 ? (
                <TableRow>
                  <TableCell className="text-center text-muted-foreground">
                    No cost data available
                  </TableCell>
                </TableRow>
              ) : (
                renderBreakdownRows(breakdownRows)
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}
