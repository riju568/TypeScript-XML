<!-- 

Enhanced single-file Next.js + TypeScript app (app/control-tower/page.tsx) with new enterprise features: simulated live telemetry (auto incrementing temp/time), interactive SVG temperature/humidity charts (including SLA band limit), invoice settlement ledger for freight & SLAs, CSV/JSON export for compliance, keyboard shortcuts (/ for search, ESC to close modals/drawers), and more robust state validation.

-->


"use client";

import React, { useMemo, useState, useReducer, useEffect, useRef } from "react";

// 1. DOMAIN TYPES & STRICT MULTI-TENANT CONTRACTS

type TenantId = "tenant_north_pharma" | "tenant_west_dairy";
type Severity = "CRITICAL" | "WARNING" | "NORMAL";
type ShipmentStatus = "IN_TRANSIT" | "AT_DOCK" | "DELAYED" | "DELIVERED";
type ExceptionStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | "ESCALATED";
type UserRole = "OPS_DIRECTOR" | "QA_COMPLIANCE" | "DISPATCHER";
type WorkspaceTab = "FLEET" | "EXCEPTIONS" | "SETTLEMENT" | "AUDIT";

interface TenantProfile {
  id: TenantId;
  name: string;
  tier: "ENTERPRISE_SLA";
  activeVehicles: number;
  monthlyVolumeCr: number;
  tempThresholdMin: number;
  tempThresholdMax: number;
  slaPenaltyRatePerPct: number; // ₹ Lakhs per % below 99% SLA
}

interface TelemetryPoint {
  timestamp: string;
  tempC: number;
  humidityPct: number;
}

interface Shipment {
  id: string;
  tenantId: TenantId;
  code: string;
  lane: string;
  carrier: string;
  cargoType: string;
  cargoValueLakhs: number;
  freightFeeLakhs: number;
  status: ShipmentStatus;
  currentTempC: number;
  currentHumidityPct: number;
  targetRangeC: [number, number];
  etaMinutes: number;
  dockSlot: string;
  slaCompliancePct: number;
  settled: boolean;
  telemetryHistory: TelemetryPoint[];
}

interface OperationalException {
  id: string;
  tenantId: TenantId;
  shipmentCode: string;
  category: "TEMP_EXCURSION" | "DOCK_CONGESTION" | "ROUTE_DEVIATION" | "POD_MISMATCH";
  severity: Exclude<Severity, "NORMAL">;
  title: string;
  financialExposureLakhs: number;
  detectedAt: string;
  status: ExceptionStatus;
  assignedRole: UserRole;
  resolutionNotes: string[];
}

interface AuditEntry {
  id: string;
  tenantId: TenantId;
  actorRole: UserRole;
  action: string;
  target: string;
  timestamp: string;
  hash: string;
}

// 2. DETERMINISTIC ENTERPRISE SEED DATA


const TENANTS: Record<TenantId, TenantProfile> = {
  tenant_north_pharma: {
    id: "tenant_north_pharma",
    name: "Aether BioLogistics Pvt. Ltd.",
    tier: "ENTERPRISE_SLA",
    activeVehicles: 342,
    monthlyVolumeCr: 48.6,
    tempThresholdMin: 2.0,
    tempThresholdMax: 8.0,
    slaPenaltyRatePerPct: 1.8,
  },
  tenant_west_dairy: {
    id: "tenant_west_dairy",
    name: "Sahyadri Fresh & Cold Chain",
    tier: "ENTERPRISE_SLA",
    activeVehicles: 518,
    monthlyVolumeCr: 74.2,
    tempThresholdMin: -2.0,
    tempThresholdMax: 4.0,
    slaPenaltyRatePerPct: 1.1,
  },
};

const INITIAL_SHIPMENTS: Shipment[] = [
  {
    id: "shp_01",
    tenantId: "tenant_north_pharma",
    code: "SHP-9041-DEL",
    lane: "Hyderabad Hub → Delhi NCR Cold Vault",
    carrier: "Snowline Express Fleet",
    cargoType: "Biologics & Insulin Vials",
    cargoValueLakhs: 84.5,
    freightFeeLakhs: 3.4,
    status: "IN_TRANSIT",
    currentTempC: 8.9,
    currentHumidityPct: 67,
    targetRangeC: [2.0, 8.0],
    etaMinutes: 145,
    dockSlot: "BAY-04 (14:30 IST)",
    slaCompliancePct: 96.4,
    settled: false,
    telemetryHistory: [
      { timestamp: "08:00", tempC: 4.2, humidityPct: 58 },
      { timestamp: "09:00", tempC: 4.8, humidityPct: 59 },
      { timestamp: "10:00", tempC: 6.1, humidityPct: 61 },
      { timestamp: "11:00", tempC: 7.7, humidityPct: 64 },
      { timestamp: "12:00", tempC: 8.9, humidityPct: 67 },
    ],
  },
  {
    id: "shp_02",
    tenantId: "tenant_north_pharma",
    code: "SHP-9048-BLR",
    lane: "Pune API Plant → Bengaluru Pharma SEZ",
    carrier: "VayuCold Refrigerated",
    cargoType: "Oncology Cold-Pack",
    cargoValueLakhs: 112.0,
    freightFeeLakhs: 4.1,
    status: "AT_DOCK",
    currentTempC: 4.1,
    currentHumidityPct: 54,
    targetRangeC: [2.0, 8.0],
    etaMinutes: 0,
    dockSlot: "BAY-01 (ACTIVE)",
    slaCompliancePct: 99.8,
    settled: false,
    telemetryHistory: [
      { timestamp: "08:00", tempC: 3.9, humidityPct: 54 },
      { timestamp: "09:00", tempC: 4.0, humidityPct: 55 },
      { timestamp: "10:00", tempC: 4.2, humidityPct: 55 },
      { timestamp: "11:00", tempC: 4.1, humidityPct: 54 },
      { timestamp: "12:00", tempC: 4.1, humidityPct: 54 },
    ],
  },
  {
    id: "shp_03",
    tenantId: "tenant_north_pharma",
    code: "SHP-9055-CCU",
    lane: "Baddi Formulation → Kolkata East Hub",
    carrier: "Eastern Reefer Corp",
    cargoType: "Vaccine Batch #V-88",
    cargoValueLakhs: 63.0,
    freightFeeLakhs: 2.9,
    status: "DELAYED",
    currentTempC: 5.4,
    currentHumidityPct: 60,
    targetRangeC: [2.0, 8.0],
    etaMinutes: 310,
    dockSlot: "BAY-09 (RESCHEDULED)",
    slaCompliancePct: 91.2,
    settled: false,
    telemetryHistory: [
      { timestamp: "08:00", tempC: 5.1, humidityPct: 60 },
      { timestamp: "09:00", tempC: 5.2, humidityPct: 60 },
      { timestamp: "10:00", tempC: 5.5, humidityPct: 61 },
      { timestamp: "11:00", tempC: 5.3, humidityPct: 60 },
      { timestamp: "12:00", tempC: 5.4, humidityPct: 60 },
    ],
  },
  {
    id: "shp_04",
    tenantId: "tenant_west_dairy",
    code: "DRY-4410-MUM",
    lane: "Baramati Chilling Center → Mumbai BKC",
    carrier: "Sahyadri Dedicated Fleet",
    cargoType: "UHT & Probiotic Dairy",
    cargoValueLakhs: 28.4,
    freightFeeLakhs: 1.4,
    status: "IN_TRANSIT",
    currentTempC: 5.6,
    currentHumidityPct: 79,
    targetRangeC: [-2.0, 4.0],
    etaMinutes: 65,
    dockSlot: "DOCK-12 (13:15 IST)",
    slaCompliancePct: 94.1,
    settled: false,
    telemetryHistory: [
      { timestamp: "08:00", tempC: 1.8, humidityPct: 72 },
      { timestamp: "09:00", tempC: 2.5, humidityPct: 73 },
      { timestamp: "10:00", tempC: 3.9, humidityPct: 75 },
      { timestamp: "11:00", tempC: 4.8, humidityPct: 77 },
      { timestamp: "12:00", tempC: 5.6, humidityPct: 79 },
    ],
  },
  {
    id: "shp_05",
    tenantId: "tenant_west_dairy",
    code: "DRY-4419-AMD",
    lane: "Anand Mega Dairy → Ahmedabad Retail DC",
    carrier: "Gujarat Cold Link",
    cargoType: "Frozen Artisanal Curd & Butter",
    cargoValueLakhs: 41.0,
    freightFeeLakhs: 1.9,
    status: "DELIVERED",
    currentTempC: 1.2,
    currentHumidityPct: 68,
    targetRangeC: [-2.0, 4.0],
    etaMinutes: 0,
    dockSlot: "COMPLETED",
    slaCompliancePct: 99.5,
    settled: true,
    telemetryHistory: [
      { timestamp: "08:00", tempC: 1.0, humidityPct: 68 },
      { timestamp: "09:00", tempC: 1.1, humidityPct: 68 },
      { timestamp: "10:00", tempC: 1.3, humidityPct: 69 },
      { timestamp: "11:00", tempC: 1.2, humidityPct: 68 },
      { timestamp: "12:00", tempC: 1.2, humidityPct: 68 },
    ],
  },
];

const INITIAL_EXCEPTIONS: OperationalException[] = [
  {
    id: "exc_101",
    tenantId: "tenant_north_pharma",
    shipmentCode: "SHP-9041-DEL",
    category: "TEMP_EXCURSION",
    severity: "CRITICAL",
    title: "Reefer Compressor Drift (+0.9°C above 8.0°C ceiling for 22m)",
    financialExposureLakhs: 84.5,
    detectedAt: "11:48 IST",
    status: "OPEN",
    assignedRole: "QA_COMPLIANCE",
    resolutionNotes: ["Auto-command sent to secondary auxiliary cooling unit."],
  },
  {
    id: "exc_102",
    tenantId: "tenant_north_pharma",
    shipmentCode: "SHP-9055-CCU",
    category: "DOCK_CONGESTION",
    severity: "WARNING",
    title: "NH-19 Toll Corridor Delay — Bay-09 Re-slotting Required",
    financialExposureLakhs: 14.2,
    detectedAt: "11:15 IST",
    status: "ACKNOWLEDGED",
    assignedRole: "DISPATCHER",
    resolutionNotes: ["Driver rerouted via bypass; warehouse notified."],
  },
  {
    id: "exc_103",
    tenantId: "tenant_west_dairy",
    shipmentCode: "DRY-4410-MUM",
    category: "TEMP_EXCURSION",
    severity: "CRITICAL",
    title: "Door Seal Pressure Drop on Highway Halt (+1.6°C excursion)",
    financialExposureLakhs: 28.4,
    detectedAt: "11:52 IST",
    status: "OPEN",
    assignedRole: "QA_COMPLIANCE",
    resolutionNotes: [],
  },
];

const INITIAL_AUDITS: AuditEntry[] = [
  {
    id: "aud_01",
    tenantId: "tenant_north_pharma",
    actorRole: "OPS_DIRECTOR",
    action: "POLICY_ENFORCED",
    target: "Automated Cold-Chain SLA Thresholds (2°C–8°C)",
    timestamp: "09:30 IST",
    hash: "0x8f9c...41e2",
  },
  {
    id: "aud_02",
    tenantId: "tenant_west_dairy",
    actorRole: "DISPATCHER",
    action: "DOCK_SLOT_CONFIRMED",
    target: "DRY-4419-AMD → Ahmedabad Retail DC",
    timestamp: "10:12 IST",
    hash: "0x3a1b...99c0",
  },
];


// 3. PURE DOMAIN HELPERS & REDUCER


interface ControlTowerState {
  shipments: Shipment[];
  exceptions: OperationalException[];
  audits: AuditEntry[];
}

type ControlTowerAction =
  | {
      type: "UPDATE_EXCEPTION_STATUS";
      payload: {
        exceptionId: string;
        tenantId: TenantId;
        nextStatus: ExceptionStatus;
        note: string;
        actorRole: UserRole;
      };
    }
  | {
      type: "TRIGGER_REMOTE_COOLING";
      payload: {
        shipmentId: string;
        tenantId: TenantId;
        actorRole: UserRole;
      };
    }
  | {
      type: "CREATE_SHIPMENT";
      payload: {
        tenantId: TenantId;
        code: string;
        lane: string;
        carrier: string;
        cargoType: string;
        cargoValueLakhs: number;
        freightFeeLakhs: number;
        actorRole: UserRole;
      };
    }
  | {
      type: "SETTLE_SHIPMENT_INVOICE";
      payload: {
        shipmentId: string;
        tenantId: TenantId;
        actorRole: UserRole;
      };
    }
  | {
      type: "SIMULATE_TELEMETRY_TICK";
      payload: {
        tenantId: TenantId;
      };
    };

function nowIstLabel(): string {
  return (
    new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }) + " IST"
  );
}

function makeAuditHash(seed: string): string {
  let acc = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    acc ^= seed.charCodeAt(i);
    acc = Math.imul(acc, 0x01000193) >>> 0;
  }
  const hex = acc.toString(16).padStart(8, "0");
  return `0x${hex.slice(0, 4)}...${hex.slice(4, 8)}`;
}

function calculateNetSettlementLakhs(
  shipment: Shipment,
  tenant: TenantProfile
): { grossLakhs: number; penaltyLakhs: number; netLakhs: number } {
  const grossLakhs = shipment.freightFeeLakhs;
  const deficitPct = Math.max(0, 99.0 - shipment.slaCompliancePct);
  const penaltyLakhs = Number(
    Math.min(grossLakhs * 0.5, deficitPct * tenant.slaPenaltyRatePerPct).toFixed(2)
  );
  const netLakhs = Number((grossLakhs - penaltyLakhs).toFixed(2));
  return { grossLakhs, penaltyLakhs, netLakhs };
}

function controlTowerReducer(
  state: ControlTowerState,
  action: ControlTowerAction
): ControlTowerState {
  const ts = nowIstLabel();

  switch (action.type) {
    case "UPDATE_EXCEPTION_STATUS": {
      const { exceptionId, tenantId, nextStatus, note, actorRole } = action.payload;
      const targetExc = state.exceptions.find(
        (e) => e.id === exceptionId && e.tenantId === tenantId
      );
      if (!targetExc) return state;

      const updatedExceptions = state.exceptions.map((exc) => {
        if (exc.id !== exceptionId || exc.tenantId !== tenantId) return exc;
        return {
          ...exc,
          status: nextStatus,
          resolutionNotes: note.trim()
            ? [...exc.resolutionNotes, `[${ts} • ${actorRole}] ${note.trim()}`]
            : exc.resolutionNotes,
        };
      });

      const auditEntry: AuditEntry = {
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tenantId,
        actorRole,
        action: `EXCEPTION_${nextStatus}`,
        target: `${targetExc.shipmentCode} (${targetExc.category})`,
        timestamp: ts,
        hash: makeAuditHash(`${exceptionId}-${nextStatus}-${ts}`),
      };

      return {
        ...state,
        exceptions: updatedExceptions,
        audits: [auditEntry, ...state.audits],
      };
    }

    case "TRIGGER_REMOTE_COOLING": {
      const { shipmentId, tenantId, actorRole } = action.payload;
      const targetShp = state.shipments.find(
        (s) => s.id === shipmentId && s.tenantId === tenantId
      );
      if (!targetShp) return state;

      const midTarget = Number(
        ((targetShp.targetRangeC[0] + targetShp.targetRangeC[1]) / 2).toFixed(1)
      );
      const nextHumidity = Math.max(48, Math.min(72, targetShp.currentHumidityPct - 4));
      const nextSla = Number(Math.min(100, targetShp.slaCompliancePct + 1.4).toFixed(1));

      const updatedShipments = state.shipments.map((shp) => {
        if (shp.id !== shipmentId || shp.tenantId !== tenantId) return shp;
        return {
          ...shp,
          currentTempC: midTarget,
          currentHumidityPct: nextHumidity,
          slaCompliancePct: nextSla,
          telemetryHistory: [
            ...shp.telemetryHistory.slice(-11),
            {
              timestamp: ts.replace(" IST", ""),
              tempC: midTarget,
              humidityPct: nextHumidity,
            },
          ],
        };
      });

      const auditEntry: AuditEntry = {
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tenantId,
        actorRole,
        action: "IOT_AUX_COOLING_OVERRIDE",
        target: `${targetShp.code} → ${midTarget}°C (${nextHumidity}% RH)`,
        timestamp: ts,
        hash: makeAuditHash(`${shipmentId}-cool-${ts}`),
      };

      return {
        ...state,
        shipments: updatedShipments,
        audits: [auditEntry, ...state.audits],
      };
    }

    case "CREATE_SHIPMENT": {
      const {
        tenantId,
        code,
        lane,
        carrier,
        cargoType,
        cargoValueLakhs,
        freightFeeLakhs,
        actorRole,
      } = action.payload;
      const profile = TENANTS[tenantId];
      const safeTemp = Number(
        ((profile.tempThresholdMin + profile.tempThresholdMax) / 2).toFixed(1)
      );

      const newShipment: Shipment = {
        id: `shp_${Date.now()}`,
        tenantId,
        code: code.toUpperCase(),
        lane,
        carrier,
        cargoType,
        cargoValueLakhs,
        freightFeeLakhs,
        status: "IN_TRANSIT",
        currentTempC: safeTemp,
        currentHumidityPct: 55,
        targetRangeC: [profile.tempThresholdMin, profile.tempThresholdMax],
        etaMinutes: 210,
        dockSlot: "BAY-07 (SCHEDULED)",
        slaCompliancePct: 100,
        settled: false,
        telemetryHistory: [
          { timestamp: "T-30m", tempC: safeTemp, humidityPct: 55 },
          { timestamp: "T-20m", tempC: safeTemp, humidityPct: 55 },
          { timestamp: "T-10m", tempC: safeTemp, humidityPct: 56 },
          { timestamp: ts.replace(" IST", ""), tempC: safeTemp, humidityPct: 55 },
        ],
      };

      const auditEntry: AuditEntry = {
        id: `aud_${Date.now()}`,
        tenantId,
        actorRole,
        action: "SHIPMENT_DISPATCHED",
        target: `${newShipment.code} (₹${cargoValueLakhs.toFixed(1)}L insured • ₹${freightFeeLakhs.toFixed(1)}L freight)`,
        timestamp: ts,
        hash: makeAuditHash(`${newShipment.code}-${ts}`),
      };

      return {
        ...state,
        shipments: [newShipment, ...state.shipments],
        audits: [auditEntry, ...state.audits],
      };
    }

    case "SETTLE_SHIPMENT_INVOICE": {
      const { shipmentId, tenantId, actorRole } = action.payload;
      const tenantProfile = TENANTS[tenantId];
      const targetShp = state.shipments.find(
        (s) => s.id === shipmentId && s.tenantId === tenantId
      );
      if (!targetShp || targetShp.settled) return state;

      const calc = calculateNetSettlementLakhs(targetShp, tenantProfile);
      const updatedShipments = state.shipments.map((s) =>
        s.id === shipmentId && s.tenantId === tenantId ? { ...s, settled: true } : s
      );

      const auditEntry: AuditEntry = {
        id: `aud_${Date.now()}`,
        tenantId,
        actorRole,
        action: "FREIGHT_SLA_SETTLED",
        target: `${targetShp.code} → Net ₹${calc.netLakhs.toFixed(2)}L (Penalty ₹${calc.penaltyLakhs.toFixed(2)}L)`,
        timestamp: ts,
        hash: makeAuditHash(`${shipmentId}-settle-${ts}`),
      };

      return {
        ...state,
        shipments: updatedShipments,
        audits: [auditEntry, ...state.audits],
      };
    }

    case "SIMULATE_TELEMETRY_TICK": {
      const { tenantId } = action.payload;
      const updatedShipments = state.shipments.map((shp, idx) => {
        if (shp.tenantId !== tenantId || shp.status === "DELIVERED") return shp;
        const wave = Math.sin((Date.now() / 3000) + idx) * 0.35;
        const nextTemp = Number((shp.currentTempC + wave * 0.25).toFixed(1));
        const nextHum = Math.max(
          45,
          Math.min(88, Math.round(shp.currentHumidityPct + (idx % 2 === 0 ? 1 : -1)))
        );
        const isBreach =
          nextTemp < shp.targetRangeC[0] || nextTemp > shp.targetRangeC[1];
        const nextSla = Number(
          Math.max(
            75,
            Math.min(100, shp.slaCompliancePct + (isBreach ? -0.2 : 0.1))
          ).toFixed(1)
        );
        const nextEta = shp.etaMinutes > 0 ? Math.max(0, shp.etaMinutes - 2) : 0;

        return {
          ...shp,
          currentTempC: nextTemp,
          currentHumidityPct: nextHum,
          slaCompliancePct: nextSla,
          etaMinutes: nextEta,
          telemetryHistory: [
            ...shp.telemetryHistory.slice(-11),
            {
              timestamp: ts.replace(" IST", ""),
              tempC: nextTemp,
              humidityPct: nextHum,
            },
          ],
        };
      });

      return { ...state, shipments: updatedShipments };
    }

    default:
      return state;
  }
}

// 4. SVG TELEMETRY LINE CHART WITH SLA BAND

function TelemetrySvgChart({
  history,
  targetRangeC,
}: {
  history: TelemetryPoint[];
  targetRangeC: [number, number];
}) {
  const width = 340;
  const height = 136;
  const padX = 28;
  const padY = 16;

  const allTemps = [
    ...history.map((h) => h.tempC),
    targetRangeC[0],
    targetRangeC[1],
  ];
  const minVal = Math.floor(Math.min(...allTemps) - 1);
  const maxVal = Math.ceil(Math.max(...allTemps) + 1);
  const span = Math.max(1, maxVal - minVal);

  const toY = (val: number) =>
    padY + ((maxVal - val) / span) * (height - padY * 2);

  const toX = (idx: number) => {
    if (history.length <= 1) return width / 2;
    return padX + (idx / (history.length - 1)) * (width - padX * 2);
  };

  const yMinBand = toY(targetRangeC[1]);
  const yMaxBand = toY(targetRangeC[0]);
  const bandTop = Math.min(yMinBand, yMaxBand);
  const bandHeight = Math.max(4, Math.abs(yMaxBand - yMinBand));

  const pointsStr = history
    .map((pt, i) => `${toX(i).toFixed(1)},${toY(pt.tempC).toFixed(1)}`)
    .join(" ");

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-36 overflow-visible"
        role="img"
        aria-label="Chamber temperature telemetry curve with SLA range band"
      >
        {/* Safe SLA Zone */}
        <rect
          x={padX}
          y={bandTop}
          width={width - padX * 2}
          height={bandHeight}
          fill="rgba(16, 185, 129, 0.14)"
          stroke="rgba(16, 185, 129, 0.4)"
          strokeDasharray="3 3"
        />

        {/* Y-Axis Min/Max Labels */}
        <text x="2" y={padY + 3} className="fill-slate-500 text-[9px] font-mono">
          {maxVal}°
        </text>
        <text
          x="2"
          y={height - padY}
          className="fill-slate-500 text-[9px] font-mono"
        >
          {minVal}°
        </text>

        {/* Telemetry Polyline */}
        {history.length > 1 && (
          <polyline
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={pointsStr}
          />
        )}

        {/* Data Points & Excursion Markers */}
        {history.map((pt, i) => {
          const cx = toX(i);
          const cy = toY(pt.tempC);
          const breached =
            pt.tempC < targetRangeC[0] || pt.tempC > targetRangeC[1];
          return (
            <g key={`${pt.timestamp}-${i}`}>
              <circle
                cx={cx}
                cy={cy}
                r={breached ? 4.2 : 3}
                fill={breached ? "#fb7185" : "#34d399"}
                stroke="#020617"
                strokeWidth="1.2"
              />
              {i % Math.max(1, Math.floor(history.length / 4)) === 0 && (
                <text
                  x={cx}
                  y={height - 2}
                  textAnchor="middle"
                  className="fill-slate-500 text-[8.5px] font-mono"
                >
                  {pt.timestamp}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}


// 5. MAIN CONTROL TOWER COMPONENT

export default function ColdChainControlTowerPage() {
  const [activeTenant, setActiveTenant] = useState<TenantId>("tenant_north_pharma");
  const [activeRole, setActiveRole] = useState<UserRole>("OPS_DIRECTOR");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("FLEET");
  const [statusFilter, setStatusFilter] = useState<ShipmentStatus | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>("shp_01");
  const [liveStreamEnabled, setLiveStreamEnabled] = useState<boolean>(true);

  const [resolutionNotesMap, setResolutionNotesMap] = useState<Record<string, string>>({});
  const [feedbackBanner, setFeedbackBanner] = useState<{
    text: string;
    tone: "info" | "warn";
  } | null>(null);

  const [showDispatchForm, setShowDispatchForm] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newLane, setNewLane] = useState("");
  const [newCarrier, setNewCarrier] = useState("Snowline Express Fleet");
  const [newCargoType, setNewCargoType] = useState("");
  const [newCargoValue, setNewCargoValue] = useState("45");
  const [newFreightFee, setNewFreightFee] = useState("2.4");

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [state, dispatch] = useReducer(controlTowerReducer, {
    shipments: INITIAL_SHIPMENTS,
    exceptions: INITIAL_EXCEPTIONS,
    audits: INITIAL_AUDITS,
  });

  const tenant = TENANTS[activeTenant];

  // Live telemetry ticker (every 4s when enabled)
  useEffect(() => {
    if (!liveStreamEnabled) return;
    const timer = window.setInterval(() => {
      dispatch({ type: "SIMULATE_TELEMETRY_TICK", payload: { tenantId: activeTenant } });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [liveStreamEnabled, activeTenant]);

  // Keyboard shortcuts: '/' focuses search, 'Escape' closes dispatch drawer
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      if (e.key === "/" && !isTyping) {
        e.preventDefault();
        setActiveTab("FLEET");
        searchInputRef.current?.focus();
      } else if (e.key === "Escape") {
        setShowDispatchForm(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const tenantShipments = useMemo(
    () => state.shipments.filter((s) => s.tenantId === activeTenant),
    [state.shipments, activeTenant]
  );

  const tenantExceptions = useMemo(
    () => state.exceptions.filter((e) => e.tenantId === activeTenant),
    [state.exceptions, activeTenant]
  );

  const tenantAudits = useMemo(
    () => state.audits.filter((a) => a.tenantId === activeTenant),
    [state.audits, activeTenant]
  );

  const filteredShipments = useMemo(() => {
    return tenantShipments.filter((shp) => {
      const matchesStatus = statusFilter === "ALL" || shp.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        shp.code.toLowerCase().includes(q) ||
        shp.lane.toLowerCase().includes(q) ||
        shp.carrier.toLowerCase().includes(q) ||
        shp.cargoType.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [tenantShipments, statusFilter, searchQuery]);

  const selectedShipment = useMemo(() => {
    return (
      tenantShipments.find((s) => s.id === selectedShipmentId) ??
      tenantShipments[0] ??
      null
    );
  }, [tenantShipments, selectedShipmentId]);

  const kpis = useMemo(() => {
    const openExceptions = tenantExceptions.filter(
      (e) => e.status === "OPEN" || e.status === "ESCALATED"
    );
    const exposureLakhs = openExceptions.reduce(
      (sum, e) => sum + e.financialExposureLakhs,
      0
    );
    const avgSla =
      tenantShipments.length > 0
        ? tenantShipments.reduce((sum, s) => sum + s.slaCompliancePct, 0) /
          tenantShipments.length
        : 100;
    const excursionsCount = tenantShipments.filter(
      (s) => s.currentTempC < s.targetRangeC[0] || s.currentTempC > s.targetRangeC[1]
    ).length;

    const unsettledNetLakhs = tenantShipments
      .filter((s) => !s.settled)
      .reduce(
        (sum, s) => sum + calculateNetSettlementLakhs(s, tenant).netLakhs,
        0
      );

    return {
      openExceptionsCount: openExceptions.length,
      exposureLakhs,
      avgSla: avgSla.toFixed(1),
      excursionsCount,
      unsettledNetLakhs: Number(unsettledNetLakhs.toFixed(2)),
    };
  }, [tenantExceptions, tenantShipments, tenant]);

  function notify(text: string, tone: "info" | "warn" = "info") {
    setFeedbackBanner({ text, tone });
  }

  function handleTenantSwitch(nextTenant: TenantId) {
    setActiveTenant(nextTenant);
    const firstForTenant = state.shipments.find((s) => s.tenantId === nextTenant);
    if (firstForTenant) setSelectedShipmentId(firstForTenant.id);
  }

  function handleResolveException(exceptionId: string, nextStatus: ExceptionStatus) {
    if (activeRole === "DISPATCHER" && nextStatus === "RESOLVED") {
      notify(
        "RBAC Block: Dispatchers can acknowledge or escalate, but QA_COMPLIANCE or OPS_DIRECTOR must sign off resolution.",
        "warn"
      );
      return;
    }
    const note = resolutionNotesMap[exceptionId] ?? "";
    if (nextStatus === "RESOLVED" && note.trim().length < 5) {
      notify(
        "CAPA Rule: Enter a root-cause/remediation note (at least 5 characters) before signing off resolution.",
        "warn"
      );
      return;
    }

    dispatch({
      type: "UPDATE_EXCEPTION_STATUS",
      payload: {
        exceptionId,
        tenantId: activeTenant,
        nextStatus,
        note,
        actorRole: activeRole,
      },
    });
    setResolutionNotesMap((prev) => ({ ...prev, [exceptionId]: "" }));
    notify(`Exception ${exceptionId.toUpperCase()} moved to ${nextStatus} & stamped in audit trail.`);
  }

  function handleRemoteCooling(shipment: Shipment) {
    dispatch({
      type: "TRIGGER_REMOTE_COOLING",
      payload: {
        shipmentId: shipment.id,
        tenantId: activeTenant,
        actorRole: activeRole,
      },
    });
    notify(`IoT Override dispatched to ${shipment.code}: Auxiliary compressor engaged.`);
  }

  function handleSettleShipment(shipment: Shipment) {
    if (activeRole === "DISPATCHER") {
      notify("RBAC Block: Only QA_COMPLIANCE or OPS_DIRECTOR can authorize freight payouts.", "warn");
      return;
    }
    dispatch({
      type: "SETTLE_SHIPMENT_INVOICE",
      payload: {
        shipmentId: shipment.id,
        tenantId: activeTenant,
        actorRole: activeRole,
      },
    });
    notify(`Settled invoice for ${shipment.code} under ${tenant.name}.`);
  }

  function handleDispatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericVal = Number(newCargoValue);
    const numericFee = Number(newFreightFee);
    if (
      !newCode.trim() ||
      !newLane.trim() ||
      !newCargoType.trim() ||
      Number.isNaN(numericVal) ||
      numericVal <= 0 ||
      Number.isNaN(numericFee) ||
      numericFee <= 0
    ) {
      notify(
        "Validation Error: Provide shipment code, lane, cargo description, and positive value/freight.",
        "warn"
      );
      return;
    }
    dispatch({
      type: "CREATE_SHIPMENT",
      payload: {
        tenantId: activeTenant,
        code: newCode.trim(),
        lane: newLane.trim(),
        carrier: newCarrier.trim() || "Enterprise Cold Fleet",
        cargoType: newCargoType.trim(),
        cargoValueLakhs: numericVal,
        freightFeeLakhs: numericFee,
        actorRole: activeRole,
      },
    });
    setNewCode("");
    setNewLane("");
    setNewCargoType("");
    setNewCargoValue("45");
    setNewFreightFee("2.4");
    setShowDispatchForm(false);
    notify(`Created refrigerated dispatch under ${tenant.name}.`);
  }

  function handleExportAuditJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      tenant: tenant.name,
      tenantId: tenant.id,
      shipments: tenantShipments,
      exceptions: tenantExceptions,
      audits: tenantAudits,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tenant.id}-compliance-export.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported compliance snapshot for ${tenant.name}.`);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans">
      {/* Top Enterprise Tenant & RBAC Bar */}
      <header className="border-b border-slate-800 bg-slate-900/95 backdrop-blur sticky top-0 z-20">
        <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center font-bold text-emerald-400">
              CT
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-white">
                  Vanguard Cold-Chain & Fleet OS
                </h1>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 border border-emerald-500/30">
                  {tenant.tier}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Multi-Tenant Telemetry, CAPA Governance & Freight Settlement • Press{" "}
                <kbd className="rounded bg-slate-800 px-1 py-0.5 text-[10px] text-slate-200">
                  /
                </kbd>{" "}
                to search
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setLiveStreamEnabled((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                liveStreamEnabled
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  : "border-slate-700 bg-slate-800 text-slate-400"
              }`}
            >
              {liveStreamEnabled ? "● Live Telemetry" : "○ Telemetry Paused"}
            </button>

            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>Tenant:</span>
              <select
                value={activeTenant}
                onChange={(e) => handleTenantSwitch(e.target.value as TenantId)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                {Object.values(TENANTS).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (₹{t.monthlyVolumeCr} Cr/mo)
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>Role:</span>
              <select
                value={activeRole}
                onChange={(e) => setActiveRole(e.target.value as UserRole)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-amber-300 focus:border-emerald-500 focus:outline-none"
              >
                <option value="OPS_DIRECTOR">OPS_DIRECTOR</option>
                <option value="QA_COMPLIANCE">QA_COMPLIANCE</option>
                <option value="DISPATCHER">DISPATCHER</option>
              </select>
            </label>

            <button
              type="button"
              onClick={handleExportAuditJson}
              className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition"
            >
              Export JSON
            </button>

            <button
              type="button"
              onClick={() => setShowDispatchForm((v) => !v)}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition"
            >
              + New Dispatch
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 space-y-6">
        {/* Feedback Banner */}
        {feedbackBanner && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between ${
              feedbackBanner.tone === "warn"
                ? "border-amber-500/40 bg-amber-950/70 text-amber-200"
                : "border-emerald-500/40 bg-emerald-950/70 text-emerald-200"
            }`}
          >
            <span>{feedbackBanner.text}</span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="opacity-80 hover:opacity-100 ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* New Dispatch Form */}
        {showDispatchForm && (
          <form
            onSubmit={handleDispatchSubmit}
            className="rounded-xl border border-slate-800 bg-slate-900 p-4 grid gap-3 sm:grid-cols-6 items-end"
          >
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Shipment Code</label>
              <input
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="SHP-9099-HYD"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Origin → Destination</label>
              <input
                value={newLane}
                onChange={(e) => setNewLane(e.target.value)}
                placeholder="Mumbai JNPT → Pune Hub"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Cargo Manifest</label>
              <input
                value={newCargoType}
                onChange={(e) => setNewCargoType(e.target.value)}
                placeholder="Biologics / Cold Dairy"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Cargo Value (₹L)</label>
              <input
                type="number"
                step="0.1"
                value={newCargoValue}
                onChange={(e) => setNewCargoValue(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Freight Fee (₹L)</label>
              <input
                type="number"
                step="0.1"
                value={newFreightFee}
                onChange={(e) => setNewFreightFee(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Dispatch
              </button>
              <button
                type="button"
                onClick={() => setShowDispatchForm(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Esc
              </button>
            </div>
          </form>
        )}

        {/* KPI Strip */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">Monthly Freight GMV</p>
            <p className="mt-1 text-2xl font-bold text-white">
              ₹{tenant.monthlyVolumeCr.toFixed(1)} Cr
            </p>
            <p className="mt-1 text-xs text-emerald-400">
              {tenant.activeVehicles} active IoT-monitored reefers
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">Cargo Value at Risk (Open SLA)</p>
            <p className="mt-1 text-2xl font-bold text-rose-400">
              ₹{kpis.exposureLakhs.toFixed(1)} L
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {kpis.openExceptionsCount} open/escalated exception(s)
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">Cold-Chain SLA Compliance</p>
            <p className="mt-1 text-2xl font-bold text-emerald-400">{kpis.avgSla}%</p>
            <p className="mt-1 text-xs text-slate-400">
              Band: {tenant.tempThresholdMin}°C to +{tenant.tempThresholdMax}°C
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">Unsettled Net Freight</p>
            <p className="mt-1 text-2xl font-bold text-sky-400">
              ₹{kpis.unsettledNetLakhs.toFixed(2)} L
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {kpis.excursionsCount} live thermal excursion(s)
            </p>
          </div>
        </section>

        {/* Workspace Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "FLEET", label: `Live Fleet (${tenantShipments.length})` },
                { id: "EXCEPTIONS", label: `Exceptions (${kpis.openExceptionsCount})` },
                { id: "SETTLEMENT", label: "Freight & SLA Settlement" },
                { id: "AUDIT", label: `Audit Ledger (${tenantAudits.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? "bg-slate-800 text-white border border-slate-700"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-500">
            Carrier: {newCarrier}
          </span>
        </div>

        {/* TAB 1: FLEET & TELEMETRY */}
        {activeTab === "FLEET" && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search shipment code, corridor, carrier, or cargo..."
                  className="flex-1 min-w-[220px] rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {(["ALL", "IN_TRANSIT", "AT_DOCK", "DELAYED", "DELIVERED"] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium ${
                          statusFilter === st
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200"
                        }`}
                      >
                        {st.replace("_", " ")}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Shipment & Corridor</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Temp / RH</th>
                      <th className="px-4 py-3 font-medium">Insured Value</th>
                      <th className="px-4 py-3 font-medium">Dock / ETA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredShipments.map((shp) => {
                      const isBreach =
                        shp.currentTempC < shp.targetRangeC[0] ||
                        shp.currentTempC > shp.targetRangeC[1];
                      const isSelected = selectedShipment?.id === shp.id;

                      return (
                        <tr
                          key={shp.id}
                          onClick={() => setSelectedShipmentId(shp.id)}
                          className={`cursor-pointer transition ${
                            isSelected ? "bg-emerald-950/30" : "hover:bg-slate-800/50"
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-white">{shp.code}</div>
                            <div className="text-[11px] text-slate-400">{shp.lane}</div>
                            <div className="text-[11px] text-slate-500">{shp.cargoType}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                shp.status === "DELAYED"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : shp.status === "DELIVERED"
                                  ? "bg-slate-700 text-slate-300"
                                  : "bg-emerald-500/20 text-emerald-300"
                              }`}
                            >
                              {shp.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-mono font-bold ${
                                isBreach ? "text-rose-400" : "text-emerald-400"
                              }`}
                            >
                              {shp.currentTempC.toFixed(1)}°C
                            </span>
                            <span className="text-slate-400 font-mono text-[11px] ml-1.5">
                              {shp.currentHumidityPct}%
                            </span>
                            <div className="text-[10px] text-slate-500">
                              [{shp.targetRangeC[0]}°..{shp.targetRangeC[1]}°]
                            </div>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-200">
                            ₹{shp.cargoValueLakhs.toFixed(1)} L
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-200">{shp.dockSlot}</div>
                            <div className="text-[11px] text-slate-500">
                              {shp.etaMinutes > 0 ? `ETA ${shp.etaMinutes}m` : "On Site"}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Telemetry Inspector */}
            <aside className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-4">
              {selectedShipment ? (
                <>
                  <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                        Telemetry Inspector
                      </span>
                      <h2 className="text-base font-bold text-white">
                        {selectedShipment.code}
                      </h2>
                      <p className="text-xs text-slate-400">
                        {selectedShipment.carrier} • {selectedShipment.currentHumidityPct}% RH
                      </p>
                    </div>
                    <span className="rounded bg-slate-800 px-2 py-1 text-xs font-mono text-slate-200">
                      SLA {selectedShipment.slaCompliancePct}%
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="text-slate-400">Chamber Curve + SLA Band</span>
                      <span className="font-mono text-slate-300">
                        {selectedShipment.targetRangeC[0]}°C to {selectedShipment.targetRangeC[1]}°C
                      </span>
                    </div>
                    <TelemetrySvgChart
                      history={selectedShipment.telemetryHistory}
                      targetRangeC={selectedShipment.targetRangeC}
                    />
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                    <p className="text-xs font-medium text-slate-200">
                      Remote Reefer Unit Control
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Engage auxiliary cooling & humidity scrub to stabilize chamber and recover SLA score.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleRemoteCooling(selectedShipment)}
                      className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition"
                    >
                      Engage Auxiliary Cooling Override
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400">Select a shipment to inspect telemetry.</p>
              )}
            </aside>
          </div>
        )}

        {/* TAB 2: EXCEPTION TRIAGE & CAPA */}
        {activeTab === "EXCEPTIONS" && (
          <section className="space-y-4">
            {tenantExceptions.map((exc) => (
              <div
                key={exc.id}
                className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          exc.severity === "CRITICAL"
                            ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                            : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        }`}
                      >
                        {exc.severity}
                      </span>
                      <span className="font-mono text-xs font-semibold text-emerald-400">
                        {exc.shipmentCode}
                      </span>
                      <span className="text-xs text-slate-500">• Detected {exc.detectedAt}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-white">{exc.title}</h3>
                    <p className="text-xs text-slate-400">
                      Exposure:{" "}
                      <span className="font-semibold text-rose-300">
                        ₹{exc.financialExposureLakhs.toFixed(1)} Lakhs
                      </span>{" "}
                      • Owner: {exc.assignedRole}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      exc.status === "RESOLVED"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : exc.status === "ESCALATED"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-slate-800 text-amber-300"
                    }`}
                  >
                    {exc.status}
                  </span>
                </div>

                {exc.resolutionNotes.length > 0 && (
                  <div className="rounded-lg bg-slate-950 p-3 space-y-1 border border-slate-800/80">
                    <p className="text-[11px] font-semibold text-slate-400">CAPA Log:</p>
                    {exc.resolutionNotes.map((note, i) => (
                      <p key={i} className="text-xs text-slate-300">
                        • {note}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    value={resolutionNotesMap[exc.id] ?? ""}
                    onChange={(e) =>
                      setResolutionNotesMap((prev) => ({
                        ...prev,
                        [exc.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter CAPA / root-cause note (required for Sign Off)..."
                    className="flex-1 min-w-[240px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleResolveException(exc.id, "ACKNOWLEDGED")}
                    className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200"
                  >
                    Acknowledge
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveException(exc.id, "ESCALATED")}
                    className="rounded-lg bg-amber-600/80 hover:bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Escalate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveException(exc.id, "RESOLVED")}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Sign Off & Resolve
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* TAB 3: FREIGHT & SLA SETTLEMENT */}
        {activeTab === "SETTLEMENT" && (
          <section className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
            <div className="border-b border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Automated Freight & SLA Credit Settlement
                </h2>
                <p className="text-xs text-slate-400">
                  SLA target 99.0% • Penalty rate: ₹{tenant.slaPenaltyRatePerPct}L per 1% shortfall (capped at 50% of freight).
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Shipment</th>
                    <th className="px-4 py-3 font-medium">SLA Score</th>
                    <th className="px-4 py-3 font-medium">Gross Freight</th>
                    <th className="px-4 py-3 font-medium">SLA Credit</th>
                    <th className="px-4 py-3 font-medium">Net Payout</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {tenantShipments.map((shp) => {
                    const calc = calculateNetSettlementLakhs(shp, tenant);
                    return (
                      <tr key={shp.id}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-white">{shp.code}</div>
                          <div className="text-[11px] text-slate-400">{shp.carrier}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-200">
                          {shp.slaCompliancePct}%
                        </td>
                        <td className="px-4 py-3 text-slate-200">
                          ₹{calc.grossLakhs.toFixed(2)} L
                        </td>
                        <td className="px-4 py-3 text-rose-400">
                          -₹{calc.penaltyLakhs.toFixed(2)} L
                        </td>
                        <td className="px-4 py-3 font-semibold text-emerald-400">
                          ₹{calc.netLakhs.toFixed(2)} L
                        </td>
                        <td className="px-4 py-3">
                          {shp.settled ? (
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                              Settled
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSettleShipment(shp)}
                              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-semibold text-white"
                            >
                              Settle Payout
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 4: COMPLIANCE AUDIT LEDGER */}
        {activeTab === "AUDIT" && (
          <section className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
            <div className="border-b border-slate-800 px-4 py-3">
              <h2 className="text-sm font-semibold text-white">
                Compliance Audit Trail
              </h2>
              <p className="text-xs text-slate-400">
                Every IoT override, CAPA transition, dispatch, and payout settlement is recorded.
              </p>
            </div>
            <div className="divide-y divide-slate-800">
              {tenantAudits.map((aud) => (
                <div
                  key={aud.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-emerald-400">
                        {aud.action}
                      </span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                        {aud.actorRole}
                      </span>
                    </div>
                    <p className="text-slate-300">{aud.target}</p>
                  </div>
                  <div className="text-right font-mono text-[11px] text-slate-500">
                    <div>{aud.timestamp}</div>
                    <div>{aud.hash}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}