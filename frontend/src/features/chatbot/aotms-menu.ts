import type { BotAction, BotButton, BotCard, BotFlow, BotRule } from "@/lib/bots/card";

/**
 * AOTMS's own starting menu: courses, AI automation, ERP, 3D websites and CRM.
 *
 * Offered on the Chatbot screen only in AOTMS's workspace, and only while the
 * bot has no cards. It fills the editor and saves nothing: the owner reads it,
 * changes what they like and presses Save. After that this file is not read
 * again, so fees and wording are edited on the screen, never here.
 */

const PHONE = "+91 80199 42233";

const WELCOME = "aotms-welcome";
const COURSES = "aotms-courses";
const TALK = "aotms-talk";

const open = (cardId: string): BotAction => ({ kind: "card", cardId });
const person: BotAction = { kind: "handoff" };

function card(id: string, name: string, title: string, info: string, buttons: [string, BotAction][], openLabel?: string): BotCard {
  return {
    id, name, title, info, imageUrls: [], files: [],
    buttons: buttons.map(([label, action], at): BotButton => ({ id: `${id}-${at + 1}`, label, action })),
    ...(openLabel ? { openLabel } : {}),
  };
}

interface Course {
  id: string;
  /** At most 24 characters: a row of the WhatsApp list. */
  label: string;
  title: string;
  duration: string;
  fee: string;
  learn: string;
  words: string[];
}

export const COURSE_LIST: Course[] = [
  { id: "data-analytics", label: "📊 Data Analytics", title: "Data Analytics", duration: "3 months", fee: "Classroom ₹30,000 · Online ₹20,000", learn: "Excel, SQL, Power BI, Python, Tableau", words: ["data analytics", "data analyst", "data analysis", "data science", "power bi", "tableau"] },
  { id: "cyber-security", label: "🔐 Cyber Security", title: "Cyber Security", duration: "3 months", fee: "Classroom ₹30,000 · Online ₹20,000", learn: "Network security, ethical hacking, SOC, penetration testing", words: ["cyber security", "cybersecurity", "ethical hacking", "hacking", "soc"] },
  { id: "sap-fico", label: "📒 SAP FICO", title: "SAP FICO", duration: "3 months", fee: "₹35,000", learn: "SAP finance and controlling", words: ["sap", "fico"] },
  { id: "python", label: "🐍 Python Full Stack", title: "Python Full Stack", duration: "5 months", fee: "₹28,000", learn: "Python, Django, REST APIs, MySQL, React", words: ["python"] },
  { id: "java", label: "☕ Java Full Stack", title: "Java Full Stack", duration: "6 months", fee: "₹30,000", learn: "Core Java, Spring Boot, Hibernate, MySQL, React", words: ["java"] },
  { id: "mern", label: "🌐 Web Dev (MERN)", title: "Full Stack Web Development (MERN)", duration: "6 months", fee: "₹30,000", learn: "HTML, CSS, JavaScript, React, Node.js, MongoDB", words: ["mern", "react", "web development course", "full stack"] },
  { id: "digital-marketing", label: "📣 Digital Marketing", title: "Digital Marketing with AI", duration: "3 months", fee: "₹18,000", learn: "SEO, Google Ads, Meta Ads, content with AI tools", words: ["digital marketing"] },
  { id: "testing", label: "🧪 Software Testing", title: "Software Testing", duration: "3.5 months", fee: "₹20,000", learn: "Manual testing, Selenium, API testing, JIRA", words: ["software testing", "testing course", "selenium"] },
  { id: "devops", label: "☁️ AWS and DevOps", title: "AWS Cloud and DevOps", duration: "4 months", fee: "₹26,000", learn: "Linux, AWS, Docker, Kubernetes, Jenkins, Terraform", words: ["aws", "devops"] },
];

interface Service {
  id: string;
  label: string;
  title: string;
  info: string;
  words: string[];
}

const SERVICES: Service[] = [
  {
    id: "aotms-automation", label: "🤖 AI Automation", title: "🤖 AI and WhatsApp Automation",
    info: "Let your business reply to customers day and night:\n\n✅ WhatsApp chatbot and automatic replies\n✅ Bulk WhatsApp messages with approved templates\n✅ AI calling in Telugu, Hindi and English\n✅ Leads from Facebook, Google Sheets and JustDial in one place\n\nThe price depends on what you need. Would you like a free demo?",
    words: ["automation", "chatbot", "ai calling", "ai agent", "ai agents", "whatsapp api", "bulk whatsapp"],
  },
  {
    id: "aotms-erp", label: "🏢 ERP Software", title: "🏢 ERP Software",
    info: "Run your daily business from one system.\n\nWe have an ERP for restaurants, and we can discuss what your business needs.\n\nThe price depends on your requirements. Would you like a free demo?",
    words: ["erp", "restaurant software", "restaurant erp"],
  },
  {
    id: "aotms-web", label: "🌐 3D Website Design", title: "🌐 3D Website Design",
    info: "Websites that make your business stand out:\n\n✅ 3D and animated design\n✅ SEO for every page\n✅ Online store, if you need one\n\nThe price depends on the pages and features. Would you like to see samples?",
    words: ["website", "websites", "web design", "web designing", "3d", "ecommerce", "e commerce", "seo"],
  },
  {
    id: "aotms-crm", label: "💼 CRM Software", title: "💼 AOTMS CRM Software",
    info: "One place for your sales team:\n\n✅ All your leads and follow-ups\n✅ WhatsApp inbox and templates\n✅ GST quotations and invoices\n✅ Attendance and mobile app\n\nThe price depends on the plan and number of users. Would you like a free demo?",
    words: ["crm", "lead management"],
  },
];

export function aotmsMenu(flowId: string): BotFlow {
  const courseCard = (id: string) => `aotms-course-${id}`;

  const cards: BotCard[] = [
    card(WELCOME, "Welcome", "👋 Welcome to AOTMS!",
      "Thank you for your message. What are you looking for?\n\nTap the button below and choose one.",
      [["🎓 IT Courses", open(COURSES)], ...SERVICES.map((s): [string, BotAction] => [s.label, open(s.id)]), ["📞 Talk to Our Team", open(TALK)]],
      "See Options"),
    card(COURSES, "Course list", "🎓 AOTMS Courses",
      "Practical training with live projects, in classroom or online, with placement support.\n\nChoose a course to see the fee and duration.",
      [...COURSE_LIST.map((c): [string, BotAction] => [c.label, open(courseCard(c.id))]), ["🏠 Main Menu", open(WELCOME)]],
      "See Courses"),
    ...COURSE_LIST.map((c) => card(courseCard(c.id), `Course: ${c.title}`, `🎓 ${c.title}`,
      `⏳ Duration: ${c.duration}\n💰 Fee: ${c.fee}\n📚 You will learn: ${c.learn}\n\n✅ Live projects\n✅ Placement support and guidance\n\nWould you like a free demo class?`,
      [["📅 Book Free Demo", person], ["🎓 Other Courses", open(COURSES)], ["🏠 Main Menu", open(WELCOME)]])),
    ...SERVICES.map((s) => card(s.id, s.title.replace(/^\S+\s/u, ""), s.title, s.info,
      [["📅 Free Demo", person], ["📞 Talk to Us", open(TALK)], ["🏠 Main Menu", open(WELCOME)]])),
    card(TALK, "Talk to our team", "📞 Talk to Our Team",
      `Call us on ${PHONE}, or tap below and we will contact you on this number.`,
      [["📞 Contact Me", person], ["🏠 Main Menu", open(WELCOME)]]),
    card("aotms-bye", "Not interested", "",
      "Okay, thank you for telling us. If you need anything later, just send Hi.", []),
  ];

  // First match wins, so the exact subject comes before the general word.
  const rule = (replyCardId: string, triggers: string[]): BotRule => ({ id: `rule-${replyCardId}`, replyCardId, triggers, enabled: true });
  const rules: BotRule[] = [
    rule("aotms-bye", ["not interested", "no interest", "stop", "unsubscribe"]),
    ...COURSE_LIST.map((c) => rule(courseCard(c.id), c.words)),
    ...SERVICES.map((s) => rule(s.id, s.words)),
    rule(TALK, ["call me", "call back", "callback", "talk to", "contact me", "internship", "internships", "final year project", "final year projects"]),
    rule(COURSES, ["course", "courses", "training", "classes", "batch", "fee", "fees", "syllabus", "placement", "placements"]),
    rule(WELCOME, ["hi", "hii", "hiii", "hello", "helo", "hlo", "hey", "hai", "namaste", "namaskaram", "good morning", "good afternoon", "good evening", "start", "menu", "details", "info", "information", "interested", "services"]),
  ];

  return {
    id: flowId,
    rootCardId: WELCOME,
    handoffMessage: `✅ Thank you! Our team will contact you soon on this number. You can also call us on ${PHONE}.`,
    cards,
    rules,
  };
}
