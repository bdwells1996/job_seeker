// ── Search URL config ──────────────────────────────────────────────────────
// Job board searches: Remote preferred, Hybrid in/around Brighton, UK
// Targeting mid/senior frontend developer roles
const SEARCH_URLS = {
	linkedin: {
		// Mid-level frontend — f_E=3 (Associate), f_WT=2 (Remote), f_WT=3 (Hybrid)
		mid: [
			"https://www.linkedin.com/jobs/search/?keywords=front+end+developer&f_WT=2&f_E=3",
			"https://www.linkedin.com/jobs/search/?keywords=frontend+developer&location=Brighton%2C+England&f_E=3",
			"https://www.linkedin.com/jobs/search/?keywords=front+end+developer&location=Brighton%2C+England&f_WT=3",
		],
		// Senior frontend — f_E=4 (Mid-Senior), f_WT=2 (Remote), f_WT=3 (Hybrid)
		senior: [
			"https://www.linkedin.com/jobs/search/?keywords=senior+front+end+developer&f_WT=2&f_E=4",
			"https://www.linkedin.com/jobs/search/?keywords=senior+frontend+developer&location=Brighton%2C+England&f_E=4",
			"https://www.linkedin.com/jobs/search/?keywords=senior+front+end+developer&location=Brighton%2C+England&f_WT=3",
		],
		// React / TypeScript specific
		entry: [
			"https://www.linkedin.com/jobs/search/?keywords=react+developer&f_WT=2&f_E=3%2C4",
			"https://www.linkedin.com/jobs/search/?keywords=react+developer&location=Brighton%2C+England",
			"https://www.linkedin.com/jobs/search/?keywords=typescript+frontend+developer&f_WT=2&f_E=3%2C4",
		],
	},
	indeed: {
		// Mid-level frontend — remote + Brighton
		mid: [
			"https://www.indeed.co.uk/jobs?q=mid+level+front+end+developer&l=Remote",
			"https://www.indeed.co.uk/jobs?q=front+end+developer&l=Brighton&radius=15",
			"https://www.indeed.co.uk/jobs?q=frontend+developer&l=Brighton&radius=15",
		],
		// Senior frontend — remote + Brighton hybrid
		senior: [
			"https://www.indeed.co.uk/jobs?q=senior+front+end+developer&l=Remote",
			"https://www.indeed.co.uk/jobs?q=senior+frontend+developer&l=Brighton&radius=15",
			"https://www.indeed.co.uk/jobs?q=senior+react+developer&l=Brighton&radius=15",
		],
		// React / TypeScript roles
		entry: [
			"https://www.indeed.co.uk/jobs?q=react+developer&l=Remote",
			"https://www.indeed.co.uk/jobs?q=react+typescript+developer&l=Brighton&radius=20",
			"https://www.indeed.co.uk/jobs?q=javascript+developer&l=Brighton&radius=15",
		],
	},
};

// Company career page searches — UK-friendly with remote/hybrid roles
const COMPANY_URLS = {
	shopify: [
		"https://www.shopify.com/careers/search?keywords=frontend&location=remote",
	],
	monzo: [
		"https://monzo.com/careers/?department=engineering&q=frontend",
	],
	thoughtworks: [
		"https://www.thoughtworks.com/en-gb/careers/jobs?q=frontend",
	],
	reed: [
		"https://www.reed.co.uk/jobs/front-end-developer-jobs-in-brighton?proximity=15",
		"https://www.reed.co.uk/jobs/senior-front-end-developer-jobs?locationName=remote",
	],
	totaljobs: [
		"https://www.totaljobs.com/jobs/front-end-developer/in-brighton",
		"https://www.totaljobs.com/jobs/senior-front-end-developer",
	],
	cv_library: [
		"https://www.cv-library.co.uk/search-jobs?q=front+end+developer&l=Brighton&distance=15",
		"https://www.cv-library.co.uk/search-jobs?q=senior+frontend+developer&l=remote",
	],
};

// ── State ──────────────────────────────────────────────────────────────────
let allJobs = [];

// ── Init ───────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
	await loadJobs();
	bindEvents();

	// Live-update if background saves new jobs while popup is open
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === "local" && changes.jobs) {
			allJobs = changes.jobs.newValue || [];
			render();
		}
	});

	// Listen for scrape results from the background worker
	chrome.runtime.onMessage.addListener(handleRuntimeMessage);
});

// ── Data ───────────────────────────────────────────────────────────────────
async function loadJobs() {
	return new Promise((resolve) => {
		chrome.runtime.sendMessage({ action: "getJobs" }, ({ jobs }) => {
			allJobs = jobs || [];
			render();
			resolve();
		});
	});
}

// ── Events ─────────────────────────────────────────────────────────────────
function bindEvents() {
	// Company career buttons
	document.querySelectorAll(".btn-company").forEach((btn) => {
		btn.addEventListener("click", () => {
			const urls = COMPANY_URLS[btn.dataset.company];
			if (urls) urls.forEach((url) => chrome.tabs.create({ url }));
		});
	});

	// Search launcher buttons
	document.querySelectorAll(".btn[data-site]").forEach((btn) => {
		btn.addEventListener("click", () => {
			const { site, role } = btn.dataset;
			const urls = SEARCH_URLS[site]?.[role];
			if (!urls) return;
			// Open one tab per location (remote + IL + WI = 3 tabs)
			urls.forEach((url) => chrome.tabs.create({ url }));
		});
	});

	// Scrape current page
	document
		.getElementById("btn-scrape")
		.addEventListener("click", scrapeCurrentPage);

	// Filters
	document.getElementById("filter-input").addEventListener("input", render);
	document.getElementById("source-filter").addEventListener("change", render);

	// Footer
	document.getElementById("btn-open-options").addEventListener("click", () => {
		chrome.runtime.openOptionsPage();
	});
	document.getElementById("btn-add-manual").addEventListener("click", () => {
		chrome.tabs.create({ url: chrome.runtime.getURL("options.html#add") });
	});
}

// ── Scraping ───────────────────────────────────────────────────────────────
async function scrapeCurrentPage() {
	const btn = document.getElementById("btn-scrape");
	const status = document.getElementById("scrape-status");

	btn.disabled = true;
	setStatus("Scraping…", "");

	try {
		const [tab] = await chrome.tabs.query({
			active: true,
			currentWindow: true,
		});

		if (
			!tab?.url?.match(
				/linkedin\.com|indeed\.com|github\.careers|careers\.google\.com|careers\.microsoft\.com|careers\.ibm\.com|myworkdayjobs\.com|careers\.amd\.com|careers\.adobe\.com/i,
			)
		) {
			setStatus(
				"⚠ Navigate to a supported job site first (LinkedIn, Indeed, or a company career page).",
				"error",
			);
			btn.disabled = false;
			return;
		}

		await chrome.scripting.executeScript({
			target: { tabId: tab.id },
			files: ["content/scraper.js"],
		});

		// Results arrive via runtime message (handleRuntimeMessage)
		// Set a timeout in case the page gives no response
		setTimeout(() => {
			if (btn.disabled) {
				setStatus(
					"⚠ No jobs found. Try scrolling to load listings first.",
					"error",
				);
				btn.disabled = false;
			}
		}, 5000);
	} catch (err) {
		setStatus(`⚠ Error: ${err.message}`, "error");
		btn.disabled = false;
	}
}

function handleRuntimeMessage(message) {
	const btn = document.getElementById("btn-scrape");
	if (message.action === "scrapeComplete") {
		const { newCount, scraped } = message;
		setStatus(
			`✓ Found ${scraped} listing${scraped !== 1 ? "s" : ""} — ${newCount} new added.`,
			"success",
		);
		btn.disabled = false;
	} else if (message.action === "scrapeError") {
		setStatus(`⚠ ${message.message}`, "error");
		btn.disabled = false;
	}
}

function setStatus(text, type = "") {
	const el = document.getElementById("scrape-status");
	el.textContent = text;
	el.className = "scrape-status" + (type ? ` ${type}` : "");
}

// ── Render ─────────────────────────────────────────────────────────────────
function render() {
	const filterText = document
		.getElementById("filter-input")
		.value.toLowerCase();
	const filterSource = document.getElementById("source-filter").value;

	const filtered = allJobs.filter((job) => {
		const matchText =
			!filterText ||
			job.title.toLowerCase().includes(filterText) ||
			(job.company || "").toLowerCase().includes(filterText);
		const matchSource = !filterSource || job.source === filterSource;
		return matchText && matchSource;
	});

	document.getElementById("job-count").textContent =
		`${allJobs.length} saved${filtered.length !== allJobs.length ? ` (${filtered.length} shown)` : ""}`;

	const list = document.getElementById("jobs-list");
	const empty = document.getElementById("empty-msg");

	if (filtered.length === 0) {
		list.innerHTML = "";
		empty.classList.remove("hidden");
		return;
	}

	empty.classList.add("hidden");
	list.innerHTML = filtered.map((job) => jobItemHTML(job)).join("");

	// Bind delete buttons
	list.querySelectorAll(".btn-delete").forEach((btn) => {
		btn.addEventListener("click", async () => {
			const { id } = btn.dataset;
			await chrome.runtime.sendMessage({ action: "deleteJob", id });
			// Storage change listener will re-render automatically
		});
	});
}

function jobItemHTML(job) {
	const sourceClass =
		{
			LinkedIn: "dot-linkedin",
			Indeed: "dot-indeed",
			GitHub: "dot-github",
			Google: "dot-google",
			IBM: "dot-ibm",
			Microsoft: "dot-microsoft",
			Nvidia: "dot-nvidia",
			AMD: "dot-amd",
			Adobe: "dot-adobe",
			Manual: "dot-manual",
		}[job.source] || "dot-other";

	const meta = [job.company, job.location].filter(Boolean).join(" · ");
	const safeTitle = escHtml(job.title);
	const safeMeta = escHtml(meta);
	const safeId = escHtml(job.id);

	return `
    <li class="job-item">
      <span class="job-source-dot ${sourceClass}" title="${escHtml(job.source)}"></span>
      <div class="job-info">
        <a class="job-title" href="${escHtml(job.url)}" target="_blank" title="${safeTitle}">${safeTitle}</a>
        ${meta ? `<span class="job-meta">${safeMeta}</span>` : ""}
      </div>
      <button class="btn-delete" data-id="${safeId}" title="Remove">✕</button>
    </li>`;
}

function escHtml(str) {
	return String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}
