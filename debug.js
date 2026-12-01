
/* CANTEEN HUB - ADMIN DEBUG SYSTEM */
(function () {
  "use strict";

  window.CanteenDebug = {
    async init(db) {
      if (!db) return;

      try {
        const { data: auth, error: authError } =
          await db.auth.getUser();

        if (authError || !auth?.user) return;

        const { data, error: roleError } =
          await db.rpc("pos_my_role");

        if (roleError) return;

        function normalizeRole(value) {
          if (typeof value === "string") {
            return value.toLowerCase().trim();
          }

          if (Array.isArray(value)) {
            return normalizeRole(value[0]);
          }

          if (value && typeof value === "object") {
            return String(
              value.role || value.pos_my_role || ""
            ).toLowerCase().trim();
          }

          return "";
        }

        const role = normalizeRole(data);

        if (role !== "admin") return;

        if (document.getElementById("chDebugButton")) return;

        const logs = [];

        function addLog(message, type = "INFO") {
          const entry =
            `[${new Date().toLocaleTimeString()}] [${type}] ${String(message)}`;

          logs.push(entry);

          const output = document.getElementById("chDebugLogs");

          if (output) {
            const line = document.createElement("div");
            line.textContent = entry;
            line.style.color =
              type === "ERROR" ? "#ff7777" :
              type === "SUCCESS" ? "#55e69a" : "#ffffff";
            line.style.padding = "5px 0";
            output.appendChild(line);
          }
        }

        const button = document.createElement("button");
        button.id = "chDebugButton";
        button.textContent = "🛠 DEBUG";
        button.style.cssText =
          "position:fixed;bottom:15px;right:15px;z-index:99998;" +
          "background:#10583c;color:white;border:0;border-radius:30px;" +
          "padding:12px 17px;font-weight:800;box-shadow:0 4px 15px #0004";

        const panel = document.createElement("div");
        panel.style.cssText =
          "display:none;position:fixed;inset:0;z-index:99999;" +
          "background:#10251d;color:white;padding:18px;" +
          "font:12px monospace;overflow:auto";

        panel.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center">
            <b style="font-size:17px">CANTEEN HUB DEBUG</b>
            <button id="chDebugClose">CLOSE</button>
          </div>
          <p style="color:#55e69a">ADMIN VERIFIED</p>
          <p id="chDebugStatus">Monitoring active</p>
          <button id="chDebugCopy">COPY LOGS</button>
          <button id="chDebugClear">CLEAR</button>
          <hr>
          <div id="chDebugLogs"
            style="white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.7">
          </div>
        `;

        document.body.append(button, panel);

        button.onclick = () => panel.style.display = "block";

        panel.querySelector("#chDebugClose").onclick =
          () => panel.style.display = "none";

        panel.querySelector("#chDebugClear").onclick = () => {
          logs.length = 0;
          panel.querySelector("#chDebugLogs").textContent = "";
        };

        panel.querySelector("#chDebugCopy").onclick = async () => {
          try {
            await navigator.clipboard.writeText(logs.join("\n"));
            alert("Debug logs copied!");
          } catch {
            alert("Copy unavailable. Select and copy logs manually.");
          }
        };

        window.addEventListener("error", event => {
          addLog(event.message, "ERROR");
          document.getElementById("chDebugStatus").textContent =
            "JavaScript error detected";
        });

        window.addEventListener("unhandledrejection", event => {
          addLog(
            event.reason?.message || String(event.reason),
            "ERROR"
          );
        });

        addLog("Admin authentication verified", "SUCCESS");
        addLog("Developer console initialized", "SUCCESS");

      } catch (error) {
        console.error("Developer console:", error.message);
      }
    }
  };
})();
