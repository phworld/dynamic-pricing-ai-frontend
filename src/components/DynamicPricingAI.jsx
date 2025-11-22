"use client";

import React, { useState, useMemo } from "react";
import {
  AlertCircle,
  DollarSign,
  Users,
  Mail,
  TrendingUp,
  Package,
  Target,
} from "lucide-react";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000";

const DynamicPricingAI = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [selectedCustomers, setSelectedCustomers] = useState([]);
  const [pricingStrategy, setPricingStrategy] = useState("retention");
  const [campaignName, setCampaignName] = useState("");
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [health, setHealth] = useState(null);
  const [testingBackend, setTestingBackend] = useState(false);

  // UI helpers
  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState("totalSpent");
  const [sortDirection, setSortDirection] = useState("desc");
  const [creatingDiscounts, setCreatingDiscounts] = useState(false);
  const [creatingCampaign, setCreatingCampaign] = useState(false);

  // Reactivation Engine (batch) state
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchResult, setBatchResult] = useState(null);
  const [batchSendToMailerLite, setBatchSendToMailerLite] = useState(false);
  const [batchMaxCustomers, setBatchMaxCustomers] = useState(2000);
  const [batchCampaignName, setBatchCampaignName] = useState("");

  // Rule config for batch reactivation (editable in UI)
  const [ruleConfig, setRuleConfig] = useState({
    tiers: [
      {
        name: "VIP Reactivation",
        minTotalSpent: 200,
        maxTotalSpent: 10000,
        minDaysSinceLastOrder: 60,
        maxDaysSinceLastOrder: 365,
        discountPercent: 25,
        discountCodePrefix: "VIPWINBACK",
        rationale:
          "High-value lapsed customers receive the strongest incentive to re-engage.",
        messagingAngle:
          "We miss you! As one of our top customers, we’ve created an exclusive offer just for you.",
        expectedValue: 60,
      },
      {
        name: "Core Reactivation",
        minTotalSpent: 75,
        maxTotalSpent: 199.99,
        minDaysSinceLastOrder: 60,
        maxDaysSinceLastOrder: 365,
        discountPercent: 20,
        discountCodePrefix: "COREWINBACK",
        rationale:
          "Mid-value customers get a solid incentive to bring them back into an active purchasing pattern.",
        messagingAngle:
          "You’ve loved Daily N’Oats before—here’s a special offer to make coming back easy.",
        expectedValue: 40,
      },
      {
        name: "Light Reactivation",
        minTotalSpent: 1,
        maxTotalSpent: 74.99,
        minDaysSinceLastOrder: 60,
        maxDaysSinceLastOrder: 365,
        discountPercent: 15,
        discountCodePrefix: "LIGHTWINBACK",
        rationale:
          "Low-spend customers receive a meaningful but efficient discount to test win-back performance.",
        messagingAngle:
          "We noticed it’s been a while—here’s a limited-time offer to try Daily N’Oats again.",
        expectedValue: 20,
      },
    ],
    default: {
      discountPercent: 10,
      discountCodePrefix: "COMEBACK",
      rationale: "Default rule for customers who do not match any tier.",
      messagingAngle:
        "We appreciate you and wanted to send a small thank-you to welcome you back.",
      expectedValue: 10,
    },
  });

  const pricingStrategies = {
    retention: {
      name: "Customer Retention",
      description:
        "Reward loyal customers with personalized discounts to increase LTV",
      icon: <Users className="w-5 h-5" />,
    },
    reactivation: {
      name: "Win-Back Campaign",
      description: "Re-engage inactive customers with compelling offers",
      icon: <TrendingUp className="w-5 h-5" />,
    },
    upsell: {
      name: "Premium Upsell",
      description: "Encourage high-value customers to purchase more",
      icon: <Package className="w-5 h-5" />,
    },
    acquisition: {
      name: "New Customer Acquisition",
      description: "Competitive pricing for first-time buyers",
      icon: <Target className="w-5 h-5" />,
    },
  };

  // ----------------------------------------
  // Backend health check
  // ----------------------------------------
  const testBackend = async () => {
    try {
      setTestingBackend(true);
      setStatus("Testing backend connection...");
      const resp = await fetch(`${API_BASE_URL}/api/health`);
      const json = await resp.json();
      setHealth(json);

      if (!resp.ok) {
        setStatus(
          `❌ Backend responded with error: ${json.error || json.message}`
        );
        return;
      }

      if (json.missingEnv && json.missingEnv.length > 0) {
        setStatus(
          `⚠️ Backend reachable but missing ENV vars: ${json.missingEnv.join(
            ", "
          )}`
        );
      } else {
        setStatus(
          "✅ Backend connected — OpenAI/Shopify/MailerLite configured properly"
        );
      }
    } catch (err) {
      console.error("Health check error:", err);
      setStatus("❌ Could not reach backend. Check if it's running.");
    } finally {
      setTestingBackend(false);
    }
  };

  // ----------------------------------------
  // Fetch customers FROM backend (backend→Shopify)
  // ----------------------------------------
  const fetchShopifyCustomers = async () => {
    setLoading(true);
    setStatus("Fetching customers from backend...");

    try {
      const resp = await fetch(`${API_BASE_URL}/api/shopify/customers`);
      const json = await resp.json();

      if (!resp.ok) {
        throw new Error(json.error || "Failed to fetch customers");
      }

      setCustomers(json.customers || []);
      setStatus(`Loaded ${json.total || 0} customers from Shopify`);
      setSelectedCustomers([]); // reset selection
      setAiAnalysis(null); // reset AI results
      setBatchResult(null); // reset batch view
    } catch (error) {
      console.error("Fetch customers error:", error);
      setStatus(`❌ Error: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  // ----------------------------------------
  // Selection helpers
  // ----------------------------------------
  const toggleCustomerSelection = (customerId) => {
    setSelectedCustomers((prev) =>
      prev.includes(customerId)
        ? prev.filter((id) => id !== customerId)
        : [...prev, customerId]
    );
  };

  const selectAllInactive = () => {
    const inactive = customers
      .filter((c) => c.daysSinceLastOrder > 60)
      .map((c) => c.id);
    setSelectedCustomers(inactive);
    setStatus(
      `Selected ${inactive.length} inactive customer${
        inactive.length === 1 ? "" : "s"
      }`
    );
  };

  const selectAllHighValue = () => {
    const highValue = customers
      .filter((c) => c.totalSpent > 100)
      .map((c) => c.id);
    setSelectedCustomers(highValue);
    setStatus(
      `Selected ${highValue.length} high-value customer${
        highValue.length === 1 ? "" : "s"
      }`
    );
  };

  const selectInactiveHighValue = () => {
    const both = customers
      .filter((c) => c.daysSinceLastOrder > 60 && c.totalSpent > 100)
      .map((c) => c.id);
    setSelectedCustomers(both);
    setStatus(
      `Selected ${both.length} inactive high-value customer${
        both.length === 1 ? "" : "s"
      }`
    );
  };

  // ----------------------------------------
  // Search & sorting
  // ----------------------------------------
  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;

    return customers.filter((c) => {
      const name = `${c.firstName || ""} ${c.lastName || ""}`.toLowerCase();
      const email = (c.email || "").toLowerCase();
      const tags = (c.tags || "").toLowerCase();
      return (
        name.includes(q) ||
        email.includes(q) ||
        tags.includes(q) ||
        String(c.id).includes(q)
      );
    });
  }, [customers, searchQuery]);

  const sortedCustomers = useMemo(() => {
    const arr = [...filteredCustomers];
    arr.sort((a, b) => {
      const dir = sortDirection === "asc" ? 1 : -1;
      let aVal;
      let bVal;

      switch (sortField) {
        case "totalSpent":
          aVal = a.totalSpent || 0;
          bVal = b.totalSpent || 0;
          break;
        case "daysSinceLastOrder":
          aVal = a.daysSinceLastOrder ?? 999;
          bVal = b.daysSinceLastOrder ?? 999;
          break;
        case "totalOrders":
          aVal = a.totalOrders || 0;
          bVal = b.totalOrders || 0;
          break;
        case "averageOrderValue":
          aVal = a.averageOrderValue || 0;
          bVal = b.averageOrderValue || 0;
          break;
        default:
          aVal = 0;
          bVal = 0;
      }

      if (aVal === bVal) return 0;
      return aVal > bVal ? dir : -dir;
    });
    return arr;
  }, [filteredCustomers, sortField, sortDirection]);

  // ----------------------------------------
  // Retention cohort stats
  // ----------------------------------------
  const cohortStats = useMemo(() => {
    if (!customers.length) return null;

    const buckets = {
      "0-30": 0,
      "31-60": 0,
      "61-90": 0,
      "90+": 0,
      Never: 0,
    };

    customers.forEach((c) => {
      const d = c.daysSinceLastOrder;
      if (d == null || d > 900) {
        buckets.Never += 1;
      } else if (d <= 30) {
        buckets["0-30"] += 1;
      } else if (d <= 60) {
        buckets["31-60"] += 1;
      } else if (d <= 90) {
        buckets["61-90"] += 1;
      } else {
        buckets["90+"] += 1;
      }
    });

    const total = customers.length || 1;
    const entries = Object.entries(buckets).map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / total) * 100),
    }));

    return { total, entries };
  }, [customers]);

  // ----------------------------------------
  // CLV lookup (if backend ever returns it)
  // ----------------------------------------
  const clvByCustomerId = useMemo(() => {
    const map = {};
    (aiAnalysis?.customerRecommendations || []).forEach((rec) => {
      if (rec.customerId != null) {
        map[rec.customerId] = {
          clvScore: rec.clvScore,
          clvTier: rec.clvTier,
        };
      }
    });
    return map;
  }, [aiAnalysis]);

  // ----------------------------------------
  // Helpers for AI recommendations vs selected customers
  // ----------------------------------------
  const getSelectedRecommendations = () => {
    if (!aiAnalysis) return [];
    const recs = aiAnalysis.customerRecommendations || [];

    // If nothing is selected in the table, default to ALL AI recommendations
    if (selectedCustomers.length === 0) return recs;

    const idSet = new Set(selectedCustomers.map((id) => String(id)));
    return recs.filter((rec) => {
      if (rec.customerId == null) return false;
      return idSet.has(String(rec.customerId));
    });
  };

  const selectedRecommendationsCount = useMemo(() => {
    if (!aiAnalysis) return 0;
    return getSelectedRecommendations().length;
  }, [aiAnalysis, selectedCustomers]);

  // ----------------------------------------
  // Analyze selected customers via OpenAI
  // ----------------------------------------
  const analyzeSelectedCustomers = async () => {
    const segment = customers.filter((c) => selectedCustomers.includes(c.id));

    if (segment.length === 0) {
      setStatus("Please select customers to analyze");
      return;
    }

    try {
      setLoading(true);
      setStatus("Analyzing selected customers with OpenAI...");

      const safeSegment = segment.map((c) => ({
        ...c,
        lastOrderDate: c.lastOrderDate
          ? new Date(c.lastOrderDate).toISOString()
          : null,
      }));

      const strategyMeta = pricingStrategies[pricingStrategy] || {};
      const strategyInfo = {
        name: strategyMeta.name || pricingStrategy,
        description: strategyMeta.description || "",
      };

      const resp = await fetch(`${API_BASE_URL}/api/ai/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerSegment: safeSegment,
          pricingStrategy,
          strategyInfo,
        }),
      });

      const json = await resp.json();

      if (!resp.ok) {
        throw new Error(json.error || "AI analysis failed");
      }

      setAiAnalysis(json);
      setStatus("✅ AI analysis complete! Review recommendations below.");
    } catch (error) {
      console.error("AI analysis error:", error);
      setStatus(`❌ AI Analysis Error: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  // ----------------------------------------
  // Create Shopify discounts from AI recs
  // ----------------------------------------
  const createShopifyDiscounts = async () => {
    if (!aiAnalysis) {
      setStatus("Run AI analysis before creating Shopify discounts.");
      return;
    }

    const selectedRecs = getSelectedRecommendations();

    if (selectedRecs.length === 0) {
      setStatus("No selected recommendations to create discounts for.");
      return;
    }

    try {
      setCreatingDiscounts(true);
      setStatus("Creating Shopify discount codes via backend...");

      const resp = await fetch(`${API_BASE_URL}/api/shopify/discounts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recommendations: selectedRecs }),
      });

      const json = await resp.json();

      if (!resp.ok) {
        throw new Error(json.error || "Shopify discount creation failed");
      }

      setStatus(
        `✅ Shopify discounts created! ${
          json.createdCodes?.length || 0
        } codes created, ${json.failedCodes?.length || 0} failed.`
      );
    } catch (error) {
      console.error("Shopify discount error:", error);
      setStatus(`❌ Shopify Discount Error: ${error.message}`);
    } finally {
      setCreatingDiscounts(false);
    }
  };

  // ----------------------------------------
  // Create MailerLite campaign from AI recs
  // ----------------------------------------
  const sendMailerLiteCampaign = async () => {
    if (!aiAnalysis) {
      setStatus("Run AI analysis before creating a campaign.");
      return;
    }

    const selectedRecs = getSelectedRecommendations();

    if (selectedRecs.length === 0) {
      setStatus("No selected recommendations to send. Check your selection.");
      return;
    }

    try {
      setCreatingCampaign(true);
      setStatus("Creating MailerLite campaign via backend...");

      const resp = await fetch(`${API_BASE_URL}/api/mailerlite/campaign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignName,
          pricingStrategy,
          selectedRecommendations: selectedRecs,
        }),
      });

      const json = await resp.json();

      if (!resp.ok) {
        throw new Error(json.error || "MailerLite campaign creation failed");
      }

      setStatus(
        `✅ Campaign created! Added ${json.addedCount} subscribers (Group ID: ${
          json.groupId || "n/a"
        }). Check MailerLite to send.`
      );
    } catch (error) {
      console.error("MailerLite campaign error:", error);
      setStatus(`❌ MailerLite Error: ${error.message}`);
    } finally {
      setCreatingCampaign(false);
    }
  };

  // ----------------------------------------
  // Reactivation Engine helpers (rule editor + batch call)
  // ----------------------------------------
  const updateTierField = (index, field, value, isNumber = false) => {
    setRuleConfig((prev) => {
      const tiers = [...prev.tiers];
      const updated = { ...tiers[index] };
      updated[field] = isNumber ? (value === "" ? "" : Number(value)) : value;
      tiers[index] = updated;
      return { ...prev, tiers };
    });
  };

  const addTier = () => {
    setRuleConfig((prev) => ({
      ...prev,
      tiers: [
        ...prev.tiers,
        {
          name: `New Tier ${prev.tiers.length + 1}`,
          minTotalSpent: 0,
          maxTotalSpent: 9999,
          minDaysSinceLastOrder: 60,
          maxDaysSinceLastOrder: 365,
          discountPercent: 10,
          discountCodePrefix: "WINBACK",
          rationale: "",
          messagingAngle: "",
          expectedValue: 10,
        },
      ],
    }));
  };

  const removeTier = (index) => {
    setRuleConfig((prev) => ({
      ...prev,
      tiers: prev.tiers.filter((_, i) => i !== index),
    }));
  };

  const updateDefaultRuleField = (field, value, isNumber = false) => {
    setRuleConfig((prev) => ({
      ...prev,
      default: {
        ...prev.default,
        [field]: isNumber
          ? value === ""
            ? ""
            : Number(value)
          : value,
      },
    }));
  };

  const runBatchReactivation = async () => {
    try {
      setBatchRunning(true);
      setStatus(
        `Running batch reactivation for up to ${batchMaxCustomers} customers…`
      );
      setBatchResult(null);

      const body = {
        pricingStrategy: "reactivation",
        ruleConfig,
        campaignName: batchCampaignName,
        maxCustomers: Number(batchMaxCustomers || 0) || 0,
        sendToMailerLite: batchSendToMailerLite,
      };

      const resp = await fetch(`${API_BASE_URL}/api/reactivation/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const json = await resp.json();

      if (!resp.ok) {
        throw new Error(json.error || "Batch reactivation failed");
      }

      setBatchResult(json);
      setStatus(
        `✅ Batch reactivation complete. Recommendations: ${
          json.totalRecommendations
        }. Customers fetched: ${json.totalCustomersFetched}${
          json.mailerLiteResult
            ? `, added to MailerLite: ${json.mailerLiteResult.addedCount}`
            : ""
        }.`
      );
    } catch (err) {
      console.error("Batch reactivation error:", err);
      setStatus(`❌ Batch Reactivation Error: ${err.message}`);
    } finally {
      setBatchRunning(false);
    }
  };

  // ----------------------------------------
  // Render
  // ----------------------------------------
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 to-blue-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-lg p-8 mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <DollarSign className="w-8 h-8 text-purple-600" />
              <h1 className="text-3xl font-bold text-gray-800">
                Dynamic Pricing AI
              </h1>
            </div>
            <p className="text-gray-600">
              AI-powered personalized pricing and win-back campaigns for Daily
              N&apos;Oats.
            </p>
          </div>
          <div className="flex flex-col items-start md:items-end gap-2">
            <button
              onClick={testBackend}
              disabled={testingBackend}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {testingBackend
                ? "Testing backend..."
                : "Test Backend Connection"}
            </button>
            {health && (
              <div className="text-xs text-gray-600">
                <div>API: {API_BASE_URL}</div>
                <div>Model: {health.openaiModel}</div>
                {health.maxCustomersAnalyzed && (
                  <div>
                    Max analyzed: {health.maxCustomersAnalyzed.toString()}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Status Messages */}
        {status && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <p className="text-blue-800 text-sm">{status}</p>
          </div>
        )}

        {/* Controls / Load customers */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold mb-1">
                1. Load Shopify Customers
              </h2>
              <p className="text-sm text-gray-600">
                Backend uses your server-side Shopify Admin API credentials.
              </p>
            </div>
            <button
              onClick={fetchShopifyCustomers}
              disabled={loading}
              className="bg-purple-600 text-white px-6 py-2 rounded-lg hover:bg-purple-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {loading ? "Loading..." : "Load Shopify Customers"}
            </button>
          </div>
          {health && health.missingEnv && health.missingEnv.length > 0 && (
            <p className="mt-2 text-xs text-red-600">
              Missing env vars on backend: {health.missingEnv.join(", ")}
            </p>
          )}
        </div>

        {/* Pricing Strategy Selection */}
        {customers.length > 0 && (
          <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
            <h2 className="text-xl font-bold mb-4">
              2. Select Pricing Strategy
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(pricingStrategies).map(([key, strategy]) => (
                <div
                  key={key}
                  onClick={() => setPricingStrategy(key)}
                  className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
                    pricingStrategy === key
                      ? "border-purple-600 bg-purple-50"
                      : "border-gray-200 hover:border-purple-300"
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div
                      className={`p-2 rounded-lg ${
                        pricingStrategy === key
                          ? "bg-purple-600 text-white"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {strategy.icon}
                    </div>
                    <h3 className="font-bold">{strategy.name}</h3>
                  </div>
                  <p className="text-sm text-gray-600">
                    {strategy.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Customer List */}
        {customers.length > 0 && (
          <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
            {/* Toolbar: filters + search + sort */}
            <div className="flex flex-col gap-3 mb-4">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <h2 className="text-xl font-bold flex items-center gap-2">
                  <Users className="w-5 h-5 text-purple-600" />
                  Customer Data ({customers.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={selectAllInactive}
                    className="text-xs sm:text-sm bg-orange-100 text-orange-700 px-3 py-1 rounded hover:bg-orange-200"
                  >
                    Select Inactive (60+ days)
                  </button>
                  <button
                    onClick={selectAllHighValue}
                    className="text-xs sm:text-sm bg-green-100 text-green-700 px-3 py-1 rounded hover:bg-green-200"
                  >
                    Select High-Value ($100+)
                  </button>
                  <button
                    onClick={selectInactiveHighValue}
                    className="text-xs sm:text-sm bg-purple-100 text-purple-700 px-3 py-1 rounded hover:bg-purple-200"
                  >
                    Inactive &amp; High-Value
                  </button>
                </div>
              </div>

              {/* Search + sort controls */}
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="flex-1">
                  <input
                    type="text"
                    placeholder="Search by name, email, tags..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full md:max-w-sm px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                  />
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-gray-600">Sort by:</span>
                  <select
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value)}
                    className="border rounded-lg px-2 py-1 text-sm"
                  >
                    <option value="totalSpent">Total Spent</option>
                    <option value="daysSinceLastOrder">
                      Days Since Last Order
                    </option>
                    <option value="totalOrders">Total Orders</option>
                    <option value="averageOrderValue">Average Order Value</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSortDirection((prev) =>
                        prev === "asc" ? "desc" : "asc"
                      )
                    }
                    className="border rounded-lg px-2 py-1 text-xs"
                  >
                    {sortDirection === "asc" ? "Asc ↑" : "Desc ↓"}
                  </button>
                </div>
              </div>
            </div>

            {/* Retention Cohort Chart */}
            {cohortStats && (
              <div className="mb-6 border rounded-lg p-4 bg-gray-50">
                <h3 className="font-semibold text-sm mb-2">
                  Retention Cohort Overview (by days since last order)
                </h3>
                <div className="space-y-2">
                  {cohortStats.entries.map((c) => (
                    <div key={c.label} className="flex items-center gap-3">
                      <div className="w-20 text-xs text-gray-600">
                        {c.label} days
                      </div>
                      <div className="flex-1">
                        <div className="h-3 bg-purple-100 rounded">
                          <div
                            className="h-3 bg-purple-600 rounded"
                            style={{
                              width: `${Math.max(
                                c.pct,
                                c.count > 0 ? 4 : 0
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                      <div className="w-20 text-right text-xs text-gray-600">
                        {c.count} ({c.pct}%)
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2 text-left">
                      <input
                        type="checkbox"
                        checked={
                          selectedCustomers.length === customers.length &&
                          customers.length > 0
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedCustomers(customers.map((c) => c.id));
                          } else {
                            setSelectedCustomers([]);
                          }
                        }}
                        className="w-4 h-4"
                      />
                    </th>
                    <th className="px-4 py-2 text-left">Customer</th>
                    <th className="px-4 py-2 text-left">Orders</th>
                    <th className="px-4 py-2 text-left">Total Spent</th>
                    <th className="px-4 py-2 text-left">AOV</th>
                    <th className="px-4 py-2 text-left">Days Since Order</th>
                    <th className="px-4 py-2 text-left">Status</th>
                    <th className="px-4 py-2 text-left">CLV (AI)</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedCustomers.map((customer) => {
                    const clv = clvByCustomerId[customer.id];
                    return (
                      <tr
                        key={customer.id}
                        className="border-b border-gray-100 hover:bg-gray-50"
                      >
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            checked={selectedCustomers.includes(customer.id)}
                            onChange={() =>
                              toggleCustomerSelection(customer.id)
                            }
                            className="w-4 h-4"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <div>
                            <div className="font-medium">
                              {customer.firstName} {customer.lastName}
                            </div>
                            <div className="text-xs text-gray-500">
                              {customer.email}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2">{customer.totalOrders}</td>
                        <td className="px-4 py-2">
                          ${customer.totalSpent.toFixed(2)}
                        </td>
                        <td className="px-4 py-2">
                          ${customer.averageOrderValue.toFixed(2)}
                        </td>
                        <td className="px-4 py-2">
                          <span
                            className={
                              customer.daysSinceLastOrder > 60
                                ? "text-red-600 font-medium"
                                : ""
                            }
                          >
                            {customer.daysSinceLastOrder > 999
                              ? "Never"
                              : `${customer.daysSinceLastOrder} days`}
                          </span>
                        </td>
                        <td className="px-4 py-2">
                          {customer.daysSinceLastOrder > 90 ? (
                            <span className="px-2 py-1 bg-red-100 text-red-700 text-xs rounded">
                              Inactive
                            </span>
                          ) : customer.daysSinceLastOrder > 60 ? (
                            <span className="px-2 py-1 bg-orange-100 text-orange-700 text-xs rounded">
                              At Risk
                            </span>
                          ) : (
                            <span className="px-2 py-1 bg-green-100 text-green-700 text-xs rounded">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          {clv && clv.clvScore != null ? (
                            <span className="inline-flex items-center px-2 py-1 rounded text-xs bg-indigo-50 text-indigo-700">
                              CLV {clv.clvScore} ({clv.clvTier || "n/a"})
                            </span>
                          ) : (
                            <span className="text-[11px] text-gray-400">
                              Run AI analysis to see CLV
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Manual AI & discount buttons */}
            <div className="mt-4 flex flex-wrap gap-4 items-center">
              <button
                onClick={analyzeSelectedCustomers}
                disabled={loading || selectedCustomers.length === 0}
                className="bg-purple-600 text-white px-6 py-2 rounded-lg hover:bg-purple-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
              >
                Analyze {selectedCustomers.length} Selected Customer
                {selectedCustomers.length !== 1 ? "s" : ""} with AI
              </button>

              <button
                onClick={createShopifyDiscounts}
                disabled={
                  creatingDiscounts ||
                  !aiAnalysis ||
                  selectedRecommendationsCount === 0
                }
                className="bg-indigo-600 text-white px-5 py-2 rounded-lg hover:bg-indigo-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-sm"
              >
                {creatingDiscounts
                  ? "Creating Shopify Discounts..."
                  : `Create Shopify Discount Codes (${selectedRecommendationsCount} customers)`}
              </button>
            </div>
          </div>
        )}

        {/* AI Analysis Results */}
        {aiAnalysis && (
          <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-purple-600" />
              AI Pricing Recommendations
            </h2>

            {/* Campaign Projection */}
            {aiAnalysis.campaignProjection && (
              <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg p-6 mb-6">
                <h3 className="font-bold text-lg mb-4">Campaign Projection</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div className="bg-white p-4 rounded-lg">
                    <div className="text-sm text-gray-600">
                      Expected Conversion
                    </div>
                    <div className="text-2xl font-bold text-purple-600">
                      {aiAnalysis.campaignProjection.expectedConversionRate}
                    </div>
                  </div>
                  <div className="bg-white p-4 rounded-lg">
                    <div className="text-sm text-gray-600">
                      Projected Revenue
                    </div>
                    <div className="text-2xl font-bold text-green-600">
                      {aiAnalysis.campaignProjection.projectedRevenue}
                    </div>
                  </div>
                  <div className="bg-white p-4 rounded-lg">
                    <div className="text-sm text-gray-600">Expected ROI</div>
                    <div className="text-2xl font-bold text-blue-600">
                      {aiAnalysis.campaignProjection.projectedROI}
                    </div>
                  </div>
                </div>

                {Array.isArray(aiAnalysis.strategicInsights) &&
                  aiAnalysis.strategicInsights.length > 0 && (
                    <div className="bg-white p-4 rounded-lg">
                      <h4 className="font-bold mb-2">Strategic Insights</h4>
                      <ul className="space-y-1">
                        {aiAnalysis.strategicInsights.map((insight, idx) => (
                          <li
                            key={idx}
                            className="text-sm text-gray-700"
                          >{`• ${insight}`}</li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>
            )}

            {/* Individual Recommendations */}
            <h3 className="font-bold text-lg mb-3">
              Individual Customer Recommendations
            </h3>
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {(aiAnalysis.customerRecommendations || []).map((rec, idx) => (
                <div
                  key={idx}
                  className="border rounded-lg p-4 hover:bg-gray-50"
                >
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <div className="font-medium">{rec.email}</div>
                      <div className="text-sm text-gray-600 mt-1">
                        {rec.messagingAngle}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-purple-600">
                        {rec.discountPercent}% OFF
                      </div>
                      <div className="text-sm text-gray-600">
                        Code: {rec.discountCode}
                      </div>
                    </div>
                  </div>
                  <div className="text-sm text-gray-700 bg-gray-50 p-3 rounded">
                    <strong>Rationale:</strong> {rec.rationale}
                  </div>
                  {typeof rec.expectedValue === "number" && (
                    <div className="text-sm text-green-600 mt-2">
                      Expected value: ${rec.expectedValue.toFixed(2)}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Campaign Setup */}
            <div className="mt-6 pt-6 border-t">
              <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                <Mail className="w-5 h-5 text-purple-600" />
                Launch Email Campaign
              </h3>

              <div className="mb-4">
                <label className="block text-sm font-medium mb-1">
                  Campaign Name
                </label>
                <input
                  type="text"
                  placeholder="e.g., Win-Back November 2025"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                />
              </div>

              <button
                onClick={sendMailerLiteCampaign}
                disabled={
                  creatingCampaign ||
                  !aiAnalysis ||
                  selectedRecommendationsCount === 0
                }
                className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center gap-2"
              >
                <Mail className="w-5 h-5" />
                {creatingCampaign
                  ? "Creating MailerLite Campaign..."
                  : `Create MailerLite Campaign (${selectedRecommendationsCount} recipients)`}
              </button>

              <p className="text-sm text-gray-600 mt-2">
                This will create a group and campaign in MailerLite with
                personalized discount codes and messaging based on the AI
                recommendations. You can review and send from your MailerLite
                dashboard.
              </p>
            </div>
          </div>
        )}

        {/* Reactivation Engine (Batch Rules + MailerLite) */}
        {customers.length > 0 && (
          <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-purple-600" />
              Reactivation Engine – Rule-Based Win-Back (All Customers)
            </h2>

            <p className="text-sm text-gray-600 mb-4">
              Use this engine to apply AI-inspired rules to your entire customer
              base (e.g., 2,000+ lapsed customers). The backend will fetch
              customers from Shopify, apply these tiers, and optionally send
              them into MailerLite as a ready-to-send win-back campaign.
            </p>

            {/* Batch Parameters */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Max Customers to Process
                </label>
                <input
                  type="number"
                  min={1}
                  max={7000}
                  value={batchMaxCustomers}
                  onChange={(e) => setBatchMaxCustomers(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">
                  e.g., 2000 for your initial win-back wave.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Batch Campaign Name
                </label>
                <input
                  type="text"
                  placeholder="e.g., Reactivation Wave 1 – VIP + Core"
                  value={batchCampaignName}
                  onChange={(e) => setBatchCampaignName(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Used when creating the MailerLite group / campaign.
                </p>
              </div>

              <div className="flex items-center gap-2 mt-6 md:mt-0">
                <input
                  id="sendToMailerLite"
                  type="checkbox"
                  checked={batchSendToMailerLite}
                  onChange={(e) =>
                    setBatchSendToMailerLite(e.target.checked)
                  }
                  className="w-4 h-4"
                />
                <label
                  htmlFor="sendToMailerLite"
                  className="text-sm text-gray-700"
                >
                  Send directly to MailerLite (create group &amp; add
                  subscribers)
                </label>
              </div>
            </div>

            {/* Rule Tiers Editor */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-lg">Reactivation Tiers</h3>
                <button
                  type="button"
                  onClick={addTier}
                  className="text-xs bg-purple-100 text-purple-700 px-3 py-1 rounded hover:bg-purple-200"
                >
                  + Add Tier
                </button>
              </div>

              <div className="space-y-4">
                {ruleConfig.tiers.map((tier, index) => (
                  <div
                    key={index}
                    className="border rounded-lg p-4 bg-gray-50 space-y-3"
                  >
                    <div className="flex justify-between items-center">
                      <input
                        type="text"
                        value={tier.name || ""}
                        onChange={(e) =>
                          updateTierField(index, "name", e.target.value)
                        }
                        className="font-semibold text-sm border rounded px-2 py-1 flex-1 mr-3"
                        placeholder={`Tier ${index + 1} Name`}
                      />
                      {ruleConfig.tiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTier(index)}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Min Total Spent ($)
                        </label>
                        <input
                          type="number"
                          value={tier.minTotalSpent}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "minTotalSpent",
                              e.target.value,
                              true
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Max Total Spent ($)
                        </label>
                        <input
                          type="number"
                          value={tier.maxTotalSpent}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "maxTotalSpent",
                              e.target.value,
                              true
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Min Days Since Last Order
                        </label>
                        <input
                          type="number"
                          value={tier.minDaysSinceLastOrder}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "minDaysSinceLastOrder",
                              e.target.value,
                              true
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Max Days Since Last Order
                        </label>
                        <input
                          type="number"
                          value={tier.maxDaysSinceLastOrder}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "maxDaysSinceLastOrder",
                              e.target.value,
                              true
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Discount %
                        </label>
                        <input
                          type="number"
                          value={tier.discountPercent}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "discountPercent",
                              e.target.value,
                              true
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Discount Code Prefix
                        </label>
                        <input
                          type="text"
                          value={tier.discountCodePrefix || ""}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "discountCodePrefix",
                              e.target.value
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs uppercase"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Expected Value ($)
                        </label>
                        <input
                          type="number"
                          value={tier.expectedValue}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "expectedValue",
                              e.target.value,
                              true
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Rationale
                        </label>
                        <textarea
                          value={tier.rationale || ""}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "rationale",
                              e.target.value
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                          rows={2}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Messaging Angle
                        </label>
                        <textarea
                          value={tier.messagingAngle || ""}
                          onChange={(e) =>
                            updateTierField(
                              index,
                              "messagingAngle",
                              e.target.value
                            )
                          }
                          className="w-full px-2 py-1 border rounded text-xs"
                          rows={2}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Default Rule */}
            <div className="mb-6 border rounded-lg p-4 bg-gray-50">
              <h3 className="font-semibold text-sm mb-2">
                Default Rule (Customers who do not match any tier)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Discount %
                  </label>
                  <input
                    type="number"
                    value={ruleConfig.default.discountPercent}
                    onChange={(e) =>
                      updateDefaultRuleField(
                        "discountPercent",
                        e.target.value,
                        true
                      )
                    }
                    className="w-full px-2 py-1 border rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Discount Code Prefix
                  </label>
                  <input
                    type="text"
                    value={ruleConfig.default.discountCodePrefix || ""}
                    onChange={(e) =>
                      updateDefaultRuleField(
                        "discountCodePrefix",
                        e.target.value
                      )
                    }
                    className="w-full px-2 py-1 border rounded text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Expected Value ($)
                  </label>
                  <input
                    type="number"
                    value={ruleConfig.default.expectedValue}
                    onChange={(e) =>
                      updateDefaultRuleField(
                        "expectedValue",
                        e.target.value,
                        true
                      )
                    }
                    className="w-full px-2 py-1 border rounded text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Rationale
                  </label>
                  <textarea
                    value={ruleConfig.default.rationale || ""}
                    onChange={(e) =>
                      updateDefaultRuleField("rationale", e.target.value)
                    }
                    className="w-full px-2 py-1 border rounded text-xs"
                    rows={2}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Messaging Angle
                  </label>
                  <textarea
                    value={ruleConfig.default.messagingAngle || ""}
                    onChange={(e) =>
                      updateDefaultRuleField(
                        "messagingAngle",
                        e.target.value
                      )
                    }
                    className="w-full px-2 py-1 border rounded text-xs"
                    rows={2}
                  />
                </div>
              </div>
            </div>

            {/* Run Batch Button */}
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={runBatchReactivation}
                disabled={batchRunning}
                className="bg-purple-700 text-white px-6 py-3 rounded-lg hover:bg-purple-800 disabled:bg-gray-300 disabled:cursor-not-allowed text-sm font-semibold"
              >
                {batchRunning
                  ? "Running Reactivation Batch..."
                  : `Run Reactivation Batch for up to ${batchMaxCustomers} customers`}
              </button>
              <p className="text-xs text-gray-500">
                Backend will fetch customers directly from Shopify, apply these
                rules, and{" "}
                {batchSendToMailerLite
                  ? "also push them into MailerLite as a ready-to-send group."
                  : "return the recommendations so you can review before sending."}
              </p>
            </div>

            {/* Batch Result Dashboard */}
            {batchResult && (
              <div className="mt-6 border-t pt-4">
                <h3 className="font-semibold text-lg mb-3">
                  Reactivation Batch Results
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div className="bg-gray-50 p-3 rounded-lg">
                    <div className="text-xs text-gray-500">
                      Customers Fetched
                    </div>
                    <div className="text-2xl font-bold text-gray-800">
                      {batchResult.totalCustomersFetched}
                    </div>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg">
                    <div className="text-xs text-gray-500">
                      Recommendations Generated
                    </div>
                    <div className="text-2xl font-bold text-purple-700">
                      {batchResult.totalRecommendations}
                    </div>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg">
                    <div className="text-xs text-gray-500">
                      Added to MailerLite
                    </div>
                    <div className="text-2xl font-bold text-green-700">
                      {batchResult.mailerLiteResult
                        ? batchResult.mailerLiteResult.addedCount
                        : 0}
                    </div>
                    {batchResult.mailerLiteResult?.groupId && (
                      <div className="text-[11px] text-gray-500 mt-1">
                        Group ID: {batchResult.mailerLiteResult.groupId}
                      </div>
                    )}
                  </div>
                </div>

                <h4 className="font-semibold text-sm mb-2">
                  Sample Recommendations (first 20)
                </h4>
                <div className="overflow-x-auto max-h-80 border rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="px-3 py-2 text-left">Email</th>
                        <th className="px-3 py-2 text-left">Discount %</th>
                        <th className="px-3 py-2 text-left">Code</th>
                        <th className="px-3 py-2 text-left">
                          Messaging Angle
                        </th>
                        <th className="px-3 py-2 text-left">Rationale</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(batchResult.sampleRecommendations || []).map(
                        (rec, idx) => (
                          <tr
                            key={idx}
                            className="border-b border-gray-100 hover:bg-gray-50"
                          >
                            <td className="px-3 py-2">{rec.email}</td>
                            <td className="px-3 py-2">
                              {rec.discountPercent}%
                            </td>
                            <td className="px-3 py-2">{rec.discountCode}</td>
                            <td className="px-3 py-2">
                              {rec.messagingAngle}
                            </td>
                            <td className="px-3 py-2">{rec.rationale}</td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Getting Started / Empty State */}
        {customers.length === 0 && (
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-xl font-bold mb-4">Getting Started</h2>
            <div className="space-y-4 text-sm text-gray-700">
              <p>
                1️⃣ Click <strong>&quot;Test Backend Connection&quot;</strong> to
                confirm your Node backend and environment variables are set
                correctly.
              </p>
              <p>
                2️⃣ Click <strong>&quot;Load Shopify Customers&quot;</strong> to
                pull customer data (orders, LTV, days since last order) from
                your Shopify store.
              </p>
              <p>
                3️⃣ Choose a{" "}
                <strong>
                  Pricing Strategy (Retention, Win-Back, Upsell, New)
                </strong>{" "}
                and select a customer segment (e.g., inactive or high-value).
              </p>
              <p>
                4️⃣ Click{" "}
                <strong>&quot;Analyze Selected Customers with AI&quot;</strong>{" "}
                to generate discount recommendations and messaging for your
                selected segment.
              </p>
              <p>
                5️⃣ Use{" "}
                <strong>&quot;Create Shopify Discount Codes&quot;</strong> and{" "}
                <strong>&quot;Create MailerLite Campaign&quot;</strong> to push
                those personalized offers into Shopify and MailerLite.
              </p>
              <p>
                6️⃣ When you&apos;re ready to scale to 2,000+ customers, use the{" "}
                <strong>Reactivation Engine</strong> to apply rule-based
                win-back tiers across your entire list and send them to
                MailerLite in one batch.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DynamicPricingAI;