// The user manual shown at /help. Written for shop owners and counter staff, in plain words, using the exact
// labels on screen. When a screen, label or rule changes, update the matching article here.
//
// Inline marks inside text: **bold** for on-screen labels, `F12` for keys (shown as key caps).

export type HelpBlock =
  | { type: "p"; text: string }
  | { type: "steps"; items: string[] }
  | { type: "list"; items: string[] }
  | { type: "tip"; text: string }
  | { type: "warn"; text: string }
  | { type: "table"; head: string[]; rows: string[][] };

export interface HelpArticle {
  id: string;
  title: string;
  /** Set when only some roles can do this (e.g. managers). */
  who?: string;
  blocks: HelpBlock[];
}

export interface HelpSection {
  id: string;
  title: string;
  intro: string;
  /** Who usually does this, shown as a small note. */
  who?: string;
  articles: HelpArticle[];
}

export const HELP: HelpSection[] = [
  {
    id: "getting-started",
    title: "Getting started",
    intro: "Register your shop, wait for approval, then set things up once before the first bill.",
    who: "Shop owner",
    articles: [
      {
        id: "register",
        title: "Register your business",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the sign-up page and click **Register your business**.",
              "Under **Your business**, enter the **Business name**, **City** and **State**. **GSTIN** is optional here (a valid GSTIN fills the state for you), but you need it before you can save bills.",
              "Under **Owner login**, enter your name, **Mobile number**, **Email** and a **Password** of at least 8 characters.",
              "Click **Register business**.",
              "Open the email we send you and click the link to confirm your email address.",
            ],
          },
          {
            type: "p",
            text: "Every new business is checked before it is switched on, usually within a day. You get an email when your shop is approved. Until then, logging in shows **Your shop is waiting for approval**.",
          },
        ],
      },
      {
        id: "first-day",
        title: "First-day setup checklist",
        blocks: [
          { type: "p", text: "Do these once, in this order. Each step is in **Settings** or **Inventory**." },
          {
            type: "steps",
            items: [
              "**Settings → Business profile**: legal name, GSTIN, state, address, and your bank and UPI details (they print on A4 bills). Bills can't be saved until the GSTIN is set.",
              "**Settings → Branches**: check your main branch, and add any other branches with their own code (for example KOC).",
              "**Settings → Billing & tax**: choose the bill paper size, the default payment mode, the maximum discount without approval and whether to print right after charging.",
              "**Settings → Users**: add your staff with their mobile number, a temporary password, a role and their branches.",
              "**Inventory → Import**: download the template, fill in your items and opening stock, and import it.",
              "**Customers**: add customers who already owe you money, then use **Add old dues** on each one.",
              "Open **POS billing**, open a shift and make your first bill.",
            ],
          },
          {
            type: "tip",
            text: "Not sure which role to give someone? See **Staff and roles** below. You can change a person's role at any time.",
          },
        ],
      },
      {
        id: "login",
        title: "Logging in and out",
        blocks: [
          {
            type: "list",
            items: [
              "In **Username**, type your mobile number or your email, then your **Password**, and click **Log in**.",
              "If you work in more than one branch, click the branch name under your shop's name in the left menu to switch. Each branch has its own stock, bills and cart.",
              "To log out, click your initials in the top right and choose **Log out**.",
            ],
          },
          {
            type: "warn",
            text: "After 8 wrong passwords in a row, that login is blocked for 15 minutes, even with the right password. Wait, or ask the owner to set a new password for you.",
          },
        ],
      },
    ],
  },
  {
    id: "billing",
    title: "Billing at the counter",
    intro: "Open a shift, pick the customer, add items, take payment and print. All from the keyboard if you like.",
    who: "Counter staff and managers",
    articles: [
      {
        id: "open-shift",
        title: "Open a shift",
        blocks: [
          {
            type: "steps",
            items: [
              "Click **POS billing** in the left menu (or press `F2`).",
              "Count the cash in the drawer. Enter the **Counter** name and the **Opening cash**.",
              "Click **Open shift**.",
            ],
          },
          {
            type: "p",
            text: "You need an open shift to bill. When you close it, you count again and see any difference.",
          },
        ],
      },
      {
        id: "make-bill",
        title: "Make a bill",
        blocks: [
          {
            type: "steps",
            items: [
              "**Who is the customer?** Type their mobile number or email and click **Start billing**. Every bill needs a customer.",
              "If they are new, enter their **Customer name** and click **Save and start billing**. If they have an email, their bill is emailed to them automatically.",
              "Add items: scan the barcode, or type part of the name, SKU or OEM number in the search box (`F3` or `/`) and press `Enter` to add the first match. Use the **Labour** chip for labour charges.",
              "Change a quantity with `+` and `−`, or select the line and press `Enter` to type it. `Del` removes the selected line.",
              "Selling wire or anything else stocked in metres or feet? Click **m** or **ft** on the line to choose how the customer is buying. The price changes to match, and stock still goes down in the item's own unit.",
              "**Vehicle no.** (optional, under the customer): type the full number (KL 07 AB 1234) or just the last digits (1234). It prints on the bill, shows in the Sales register, and you can search **Invoices** by it. Forgot it? Open the invoice and click **Add** next to **Vehicle no.**",
              "Choose how they pay: **Cash** (`Alt+1`), **UPI** (`Alt+2`), **Card** (`Alt+3`) or **Pay later** (`Alt+4`).",
              "Press `F12` (or click **Charge**). The payment box shows the **Bill total**, what was **Received**, and either the **Change to return** or the **Balance (pay later)**. Press `Enter` (or click **Complete and print**) to save the bill and print it.",
            ],
          },
          {
            type: "tip",
            text: "Customer paying the exact total in cash? Press `F4` to charge it straight away, without the payment box.",
          },
        ],
      },
      {
        id: "discounts",
        title: "Give a discount",
        blocks: [
          {
            type: "list",
            items: [
              "On one line: select the line and press `Shift+F9`, or click **Discount** on the line.",
              "On the whole bill: press `F9`, or click **Discount on bill** under the totals. It is spread across the lines before GST.",
              "Choose **₹ Amount** or **% Percent**, enter the value and click **Apply**.",
            ],
          },
          {
            type: "p",
            text: "If the discount is above your limit (set in **Settings → Billing & tax**), the cart says a manager will approve it when you charge.",
          },
        ],
      },
      {
        id: "payment",
        title: "Take payment, split payments and Pay later",
        blocks: [
          {
            type: "list",
            items: [
              "For cash, type the **Cash received**. If it is more than the bill, the box shows the **Change to return**; if it is less, the rest is added to the customer's dues as **Balance (pay later)**.",
              "For UPI or card, add the **Reference** (UPI ref. no., or the last 4 digits or approval code).",
              "Customer paying part cash and part UPI? Click **Split payment** to add another line.",
              "Anything not paid now is kept as the customer's **Dues (pay later)**. With **Pay later** selected, the whole bill becomes dues.",
              "**Pay later** only works once a customer is on the bill. The cart shows how much they **Can still owe** and in how many days they must pay.",
            ],
          },
          {
            type: "p",
            text: "Bank transfer and cheque payments are not taken at the POS. Record them later on the invoice with **Collect**.",
          },
        ],
      },
      {
        id: "approval",
        title: "Manager approval",
        blocks: [
          {
            type: "p",
            text: "When a discount is above the limit, or the dues would go above the customer's **Maximum dues allowed**, the box **Manager approval needed** appears.",
          },
          {
            type: "steps",
            items: [
              "A manager or the owner types their own **Manager's mobile number** and **Password** on your screen.",
              "They click **Approve and charge**. Their name is saved on the invoice as the approver.",
            ],
          },
          {
            type: "warn",
            text: "You can't approve your own bill. After 8 wrong tries, approvals from that counter and for that manager are blocked for 15 minutes.",
          },
        ],
      },
      {
        id: "print",
        title: "Print or reprint a bill",
        blocks: [
          {
            type: "list",
            items: [
              "**Complete and print** saves the bill and prints it straight away in your default size (Settings → Billing & tax). The cart is then ready for the next bill.",
              "To reprint the last bill, press `Ctrl+P` or click **Reprint** below the cart.",
              "Older bills: open the invoice and use **Print**.",
            ],
          },
          {
            type: "tip",
            text: "Thermal printer cutting off the edges? In the browser's print window, set margins to none and scale to 100%.",
          },
        ],
      },
      {
        id: "hold",
        title: "Hold a bill and serve the next customer",
        blocks: [
          {
            type: "list",
            items: [
              "Press `F8` (**Hold cart**), give it a label if you like, and click **Hold cart**.",
              "Press `F6` to see **Held carts**, then **Resume** one, or **Discard** it.",
              "Held carts are shared by everyone at the branch.",
            ],
          },
        ],
      },
      {
        id: "phone-scanner",
        title: "Scan barcodes with your phone",
        blocks: [
          {
            type: "p",
            text: "No barcode scanner at the counter? Any phone with a camera can scan parts into the bill on the counter PC.",
          },
          {
            type: "steps",
            items: [
              "On the counter PC, in POS billing, click **Scan with phone** at the top. A QR code opens.",
              "On the phone, open the camera, point it at the QR code and open the link it shows.",
              "Allow the camera when the phone asks. The PC shows **Phone connected**.",
              "Point the phone at a part's barcode. The phone beeps and the part is added to the bill on the PC. Scan the same part again to add one more.",
              "When you are done, click **Phone scanner** on the PC and then **Stop phone scanner**.",
            ],
          },
          {
            type: "list",
            items: [
              "The phone needs internet, but it doesn't have to be on the shop's Wi-Fi, and nobody has to log in on it.",
              "The phone shows each scanned part with its price, or **No part has this barcode** when the code isn't in your items.",
              "Parts scanned before the customer is attached are added as soon as you attach the customer.",
              "Barcode won't read? Turn on the light (if your phone has one) or type the code in **Or type the barcode / part number** and tap **Add**.",
            ],
          },
          {
            type: "tip",
            text: "The link works for 12 hours or until you stop it. Making a new QR code stops the old one, so each counter has one phone at a time.",
          },
        ],
      },
      {
        id: "close-shift",
        title: "Close the shift",
        blocks: [
          {
            type: "steps",
            items: [
              "Click **Close shift** at the top of the POS.",
              "Count what you took in each method and enter it next to **Cash**, **UPI** and **Card**. The expected cash includes the opening cash.",
              "To count the drawer note by note, click **Count cash by notes** and type how many ₹500, ₹200 … ₹1 you have. The cash total fills in by itself, and the shift report shows the notes.",
              "Add a **Note** if something is off, and click **Close shift**.",
              "Check the difference for each method. Click **View report** to print the shift report.",
            ],
          },
          { type: "p", text: "Past shifts are under **Invoices → Shifts**." },
        ],
      },
    ],
  },
  {
    id: "shortcuts",
    title: "Keyboard shortcuts",
    intro: "Function keys work even while you are typing in a box. Press `F1` in the POS to see this list.",
    articles: [
      {
        id: "pos-keys",
        title: "In POS billing",
        blocks: [
          {
            type: "table",
            head: ["Key", "What it does"],
            rows: [
              ["`F3` or `/`", "Search items or scan a barcode"],
              ["`↑` `↓`", "Select a line in the cart"],
              ["`+` `−`", "Quantity of the selected line up or down by 1"],
              ["`Enter`", "Type the quantity of the selected line"],
              ["`Del`", "Remove the selected line"],
              ["`Shift+F9`", "Discount on the selected line"],
              ["`F9`", "Discount on the whole bill"],
              ["`F7`", "Attach a customer"],
              ["`Alt+1` `Alt+2` `Alt+3`", "Pay by Cash, UPI or Card"],
              ["`Alt+4`", "Pay later (dues)"],
              ["`F12`", "Charge"],
              ["`F4`", "Exact cash: charge the full total in cash"],
              ["`F8`", "Hold the bill"],
              ["`F6`", "Held bills"],
              ["`F10`", "New bill (clears the cart)"],
              ["`Ctrl+P`", "Reprint the last bill"],
              ["`F1`", "Show the shortcuts"],
              ["`Esc`", "Close a box, or go back to search"],
            ],
          },
        ],
      },
      {
        id: "app-keys",
        title: "Anywhere in the app",
        blocks: [
          {
            type: "table",
            head: ["Key", "What it does"],
            rows: [
              ["`Ctrl+K` (or `F3`)", "Search pages, invoices, customers and parts"],
              ["`F2`", "Go to POS billing"],
            ],
          },
        ],
      },
    ],
  },
  {
    id: "invoices",
    title: "Invoices and payments",
    intro: "Find any bill, collect dues, correct mistakes and handle returns.",
    articles: [
      {
        id: "find",
        title: "Find an invoice",
        blocks: [
          {
            type: "p",
            text: "Open **Invoices**. Search by invoice number, customer or mobile, and filter by date, payment method, branch or status (**Paid**, **Partly paid**, **Unpaid**, **Overdue**, **Cancelled**). Click a row to open it.",
          },
        ],
      },
      {
        id: "collect",
        title: "Collect dues on a bill",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the invoice and click **Collect**.",
              "Choose the **Method** (Cash, UPI, Card, Bank transfer or Cheque) and the **Amount**. It starts at the full balance.",
              "Add a **Reference** such as the UPI ref., cheque or UTR number, and click **Record**.",
            ],
          },
        ],
      },
      {
        id: "reverse",
        title: "Undo a wrong payment",
        who: "Managers",
        blocks: [
          {
            type: "p",
            text: "On the invoice, click **Reverse** next to the payment, enter a **Reason** and click **Reverse payment**. A reversal is added and the balance goes back up; the original payment stays on record.",
          },
        ],
      },
      {
        id: "returns",
        title: "Customer returns an item (credit note)",
        who: "Managers",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the invoice and click **Credit note**.",
              "In **Items to return**, enter how many of each item came back.",
              "Enter the **Reason**. If they had paid more than the new total, choose the **Refund method**.",
              "Click **Create credit note**. The items go back to stock, and the customer's balance or refund is adjusted.",
            ],
          },
          { type: "p", text: "Credit notes are listed under **Invoices → Credit notes** and can be printed." },
        ],
      },
      {
        id: "cancel",
        title: "Cancel a bill",
        who: "Managers",
        blocks: [
          {
            type: "p",
            text: "Open the invoice, click **⋯ → Cancel invoice**, enter a **Reason** and confirm. All its stock comes back and any money received is recorded as refunded. The invoice number is kept, marked cancelled.",
          },
          {
            type: "warn",
            text: "A bill that already has a credit note can't be cancelled. Return the remaining items with another credit note instead.",
          },
        ],
      },
    ],
  },
  {
    id: "offline-sharing",
    title: "No internet, WhatsApp, UPI and your data",
    intro:
      "Keep billing when the internet drops, send bills and reminders on WhatsApp, take UPI by QR, and download your data.",
    articles: [
      {
        id: "offline",
        title: "Billing when the internet is down",
        blocks: [
          {
            type: "p",
            text: "If the internet drops while the POS is open, keep billing. Items and customers this computer has already shown are kept on it. When you charge, the bill is saved on this computer and a yellow bar shows **bills saved on this computer**. They are sent by themselves when the internet is back, and get their invoice number then.",
          },
          {
            type: "list",
            items: [
              "A customer must have been billed on this computer before; new customers need the internet.",
              "Print the bill from **Invoices** once it is sent.",
              "If the server refuses a bill (for example, the shift was closed or a manager must approve), the bar turns red. Press **See bills**, then **Try again** or **Discard**.",
            ],
          },
          {
            type: "warn",
            text: "Bills saved offline live only in this browser. Don't clear the browser data or sign out until the bar is gone.",
          },
        ],
      },
      {
        id: "whatsapp",
        title: "Send a bill or a dues reminder on WhatsApp",
        blocks: [
          {
            type: "list",
            items: [
              "Open the bill in **Invoices** and press **WhatsApp**, or press **WhatsApp** next to **Reprint** in the POS right after billing.",
              "On the customer's page, press **Send dues reminder on WhatsApp** to send what they owe.",
              "WhatsApp opens with the message ready for the customer's number. Check it and press Send.",
            ],
          },
        ],
      },
      {
        id: "upi-qr",
        title: "Take payment by UPI QR code",
        blocks: [
          {
            type: "p",
            text: "Enter your **UPI ID** in **Settings → Business profile**. In the POS payment box, choose UPI: a QR code with the amount appears for the customer to scan. Printed bills with a balance due also carry a QR code for that amount.",
          },
        ],
      },
      {
        id: "download-data",
        title: "Download all your data",
        who: "Shop owner",
        blocks: [
          {
            type: "p",
            text: "Open **Settings → Download your data**. Download customers, suppliers, items and stock as they are today, and bills, payments and stock movements for a period (up to about a year per file), as **Excel** or **CSV**.",
          },
        ],
      },
    ],
  },
  {
    id: "warranty",
    title: "Batteries, serial numbers and warranty",
    intro:
      "Record the serial number of each battery sold, check its warranty in seconds, and handle claims and old-battery exchange.",
    who: "Counter staff, store keepers and managers",
    articles: [
      {
        id: "serial-items",
        title: "Set up an item with serial numbers and warranty",
        who: "Whoever edits items",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Inventory → Items**, open the battery and press **Edit**.",
              "In **Serial numbers & warranty**, tick **Track serial numbers** and enter **Warranty (months)**, for example 48.",
              "To record units already on the shelf, open the item and press **Add** on the **Serial numbers** card. Scan each unit; one serial per line.",
            ],
          },
          {
            type: "tip",
            text: "Only items sold in whole units (pieces, sets) can track serial numbers. The warranty is counted from the bill date: 12 months from 16-12-2026 runs till 15-12-2027.",
          },
        ],
      },
      {
        id: "sell-serial",
        title: "Sell a battery with its serial number",
        blocks: [
          {
            type: "steps",
            items: [
              "Add the battery to the cart as usual. The line shows **Serial nos. 0/1** in orange.",
              "Click it, scan or type the serial number printed on the battery and press Enter. With 2 batteries, enter 2 serial numbers.",
              "Charge as usual. If a serial number is missing, the box opens by itself when you press `F12`.",
            ],
          },
          {
            type: "p",
            text: "The bill shows each serial number and the warranty end date. A serial number already sold to someone else is refused.",
          },
        ],
      },
      {
        id: "old-battery",
        title: "Take an old battery in exchange",
        blocks: [
          {
            type: "steps",
            items: [
              'Once only: add an item such as "Old battery (scrap)" and tick **Scrap item (old part taken back)**. It is hidden from the POS item list.',
              "At the POS, click **Old part exchange** under the totals, choose the old part, how many, and the value you give for it, then **Add** and **Save**.",
              "**To collect** shows what the customer still pays. The old battery goes into scrap stock at that value.",
            ],
          },
          {
            type: "p",
            text: "GST stays on the full bill: the exchange is shown as a payment, **Old part exchange**. It is not counted as cash at shift close. Cancelling the bill takes the old part back out of stock.",
          },
        ],
      },
      {
        id: "warranty-check",
        title: "Check a warranty and open a claim",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Warranty** and scan or type the serial number in **Warranty check**.",
              "You see the item, customer, bill and whether it is **In warranty**. Press **New warranty claim**.",
              "Write the **Complaint**. After the warranty has ended you must also say why you are claiming anyway.",
            ],
          },
        ],
      },
      {
        id: "warranty-claim",
        title: "Settle a warranty claim",
        who: "Users who can manage warranty",
        blocks: [
          {
            type: "list",
            items: [
              "**Sent to supplier**: note which supplier the unit went to.",
              "**Give replacement**: scan the new unit's serial number. One unit leaves stock and goes to the customer with the old unit's warranty end date.",
              "**Reject**: give the reason. The unit stays the customer's.",
              "**Close claim**: once replaced or rejected, close it to finish.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "customers",
    title: "Customers and dues",
    intro: "Every bill has a customer. Set how much each one can owe, and track who owes what.",
    articles: [
      {
        id: "add-customer",
        title: "Add or edit a customer",
        blocks: [
          {
            type: "list",
            items: [
              "Open **Customers → New customer**. The **Mobile** number is how the POS finds them.",
              "**Customer type** is Retail, Mechanic / garage, Dealer / retailer, Fleet or Business (B2B). Business customers need a **GSTIN**.",
              "**Price level** (under **Pricing**): which price they pay. Choosing a type fills in its usual level; you can change it.",
              "For a mechanic, **Commission on referred bills** is the % they earn on bills of customers they send you.",
              "**Maximum dues allowed**: how much they may owe you at most. Set 0 if they must always pay the full bill.",
              "**Days to clear dues**: bills show as overdue after this many days.",
            ],
          },
          {
            type: "p",
            text: "Tax on the bill: a customer with a GSTIN from another state is charged IGST. Everyone else buying at your counter is charged CGST + SGST.",
          },
        ],
      },
      {
        id: "old-dues",
        title: "Bring in old dues from your ledger book",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the customer and click **Add old dues**.",
              "Enter the **Amount they owe**, the date it has been **Owed since**, and a **Note** (for example, page 12 of the old ledger).",
              "Click **Add**. It appears as an **Old dues** bill that you collect like any other.",
            ],
          },
          { type: "p", text: "Old dues are not a sale, so they don't count in sales or GST reports." },
        ],
      },
      {
        id: "customer-prices",
        title: "Mechanic, dealer and wholesale prices",
        who: "Owner, Branch manager",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the item, click **Edit**, and fill in **Customer prices**: **Mechanic price**, **Dealer price** or **Wholesale price**. Leave one blank and that customer pays the sale price.",
              "Optional: **Add quantity price** for a lower price from a quantity on (for example 10 or more), for every customer.",
              "On the customer, set the **Price level**.",
            ],
          },
          {
            type: "p",
            text: "At the POS the price changes by itself when you pick the customer or change the quantity; the customer's price level shows next to their name. A price with GST above the item's MRP stops the bill while **Never sell above MRP** is on (Settings → Billing).",
          },
        ],
      },
      {
        id: "statement",
        title: "Customer statement",
        blocks: [
          {
            type: "list",
            items: [
              "Open the customer: **Statement** lists bills, payments, refunds and credit notes with the balance after each.",
              "Pick **From** and **To**; earlier entries make up the **Opening balance**.",
              '**Print / PDF** opens a statement to print or save as PDF (choose "Save as PDF" in the print window); **Excel** and **CSV** download it.',
            ],
          },
        ],
      },
      {
        id: "mechanic-referrals",
        title: "Mechanic referrals and commission",
        blocks: [
          {
            type: "steps",
            items: [
              "Add the mechanic as a customer with type **Mechanic / garage** and their **Commission on referred bills**.",
              "At the POS, after picking the customer, type the mechanic's name in **Sent by** and press Enter.",
              "**Reports → Mechanic commission** shows what each mechanic has earned in the period, bill by bill.",
            ],
          },
          {
            type: "p",
            text: "Commission is on the bill value before GST, less any returns. The % on the day of the bill is kept, so changing it later doesn't change old bills.",
          },
        ],
      },
      {
        id: "vehicle-history",
        title: "What was fitted to a vehicle before",
        blocks: [
          {
            type: "p",
            text: "Open **Invoices → Vehicle history** and type the vehicle number, or just its last digits. You see every bill for it in all your branches, with the parts sold. Bills only show here when the **Vehicle no.** was filled in at the POS.",
          },
        ],
      },
      {
        id: "who-owes",
        title: "See who owes you money",
        blocks: [
          {
            type: "list",
            items: [
              "On a customer's page: **Total dues now** and how much they **Can still owe**.",
              "For everyone: **Reports → Receivables ageing** shows each customer's dues by how late they are.",
              "On the **Dashboard**: the **Receivables** card shows the overdue count.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "stock",
    title: "Items and stock",
    intro: "Keep items, prices and stock right in every branch.",
    who: "Owner, managers and storekeepers",
    articles: [
      {
        id: "items",
        title: "Add an item",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Inventory → New item**.",
              "Enter the **SKU**, **Item name**, unit, brand and category. Type in **Brand** or **Category** to search; if it isn't there, click **Create brand …** (or **Create category …**) to add it on the spot.",
              "Under **Pricing & tax**, pick the **HSN code** (it sets the GST rate) and enter the **Sale price** and **MRP**. Tick **Sale price includes GST** if your price already has tax in it.",
              "Add the **Barcodes** printed on the box, or leave it empty to print labels with the SKU.",
              "Tick the vehicles it fits under **Fits vehicles**.",
              "Under **Other part numbers**, click **Add number** for each OEM, other brand's or old number the part is known by. Searching any of them finds the item, with or without dashes and spaces.",
              "Under **Alternate parts**, search and add parts that can be sold instead (another brand of the same filter, say). The link works both ways.",
              "Click **Save item**.",
            ],
          },
          {
            type: "p",
            text: "To set the minimum stock, reorder quantity and shelf location, open the item and click **Edit levels**. Items at or below the minimum show in **Low stock** and go on the **Order list** when they sell down to it.",
          },
        ],
      },
      {
        id: "import",
        title: "Import many items at once",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Inventory → Import** and click **Download template**.",
              "Fill it in (Excel works; save it as CSV). Only **sku**, **name** and **salePrice** are required. Put opening stock in **openingQty**.",
              "Click **Choose file**. Tick **Update existing items with the same SKU** to change prices of items you already have.",
              "Check the preview. Fix rows marked **Error** in your file and choose it again.",
              "Click **Import**.",
            ],
          },
          { type: "p", text: "Up to 2,000 rows per file. New brands and categories are created for you." },
        ],
      },
      {
        id: "adjust",
        title: "Correct stock (adjustments)",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the item and click **Adjust stock**, or go to **Inventory → Adjustments**.",
              "Enter the change: +5 adds five, −2 removes two.",
              "Pick a **Reason**: Count correction, Damaged, Expired, Opening stock or Other (Other needs a note).",
              "Click **Save adjustment**.",
            ],
          },
          {
            type: "p",
            text: "Adjustments worth more than the approval limit (₹5,000 at purchase price unless changed) wait as **Awaiting approval** until a manager clicks **Approve and post**.",
          },
        ],
      },
      {
        id: "stock-count",
        title: "Count the stock (stock audit)",
        who: "Owner, branch manager, storekeeper",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Inventory → Stock count → Start stock count**.",
              "Pick a **Category** and/or a **Rack** (R2 counts R2-A, R2-B…), or leave both empty for the whole branch. Tick **Also list items with no stock** to catch parts the system shows as zero.",
              "Count the shelf. Type the quantity in **Counted** and press Enter to go to the next line, or scan each piece: every scan adds 1. Scanning a part that isn't on the list adds it.",
              "Use **Not counted** and **Differences** to check your work. Counts are saved as you go, so you can stop and continue later.",
              "Click **Finish and correct stock**. The differences become one stock adjustment (reason: count correction).",
            ],
          },
          {
            type: "p",
            text: "Bills made while you count are kept: only the difference you found is applied. Items you didn't count are left as they are. A large correction waits for a manager's approval, like any adjustment.",
          },
        ],
      },
      {
        id: "transfer",
        title: "Move stock to another branch",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Inventory → Transfers → New transfer**.",
              "Choose **To branch**, add the items and quantities, and a **Note** such as the driver's name.",
              "Click **Dispatch transfer**. The stock leaves this branch and shows as **In transit**.",
              "At the other branch, switch to that branch, open the transfer and click **Receive stock**.",
            ],
          },
        ],
      },
      {
        id: "labels",
        title: "Print barcode labels",
        blocks: [
          {
            type: "p",
            text: "Open the item and click **Print labels**, enter the number of **Copies** and click **Print**. Labels are 50 × 25 mm with name, SKU, price and barcode. Set the printer to 100% scale.",
          },
        ],
      },
      {
        id: "order-list",
        title: "Order list: what to buy",
        blocks: [
          {
            type: "p",
            text: "Open **Inventory → Order list**. When a sale or stock change takes an item down to its minimum stock (or to 0 if no minimum is set), the item is added for you, marked **Ran out**. The quantity is the item's **Reorder quantity**, or enough to get back to the minimum.",
          },
          {
            type: "steps",
            items: [
              "To add an item yourself, click **Add item**, search for the part, enter the **Quantity to order** and an optional **Note**, and click **Add to list**. On the **Stock** tab you can also click the list button at the end of a row.",
              "To change the quantity or note, click the row.",
              "Click **Print** or **Download Excel** to send the list to your supplier.",
              "Once ordered, open the row's menu and click **Remove from list**.",
              "Or click **Create purchase order**, choose the supplier, untick anything you are not buying from them and click **Order**. The ticked items leave the list and a purchase order opens (see **Purchases**).",
            ],
          },
          {
            type: "tip",
            text: "Items marked **Ran out** leave the list by themselves when new stock comes in. Items you added yourself stay until you remove them. Each branch has its own list.",
          },
        ],
      },
      {
        id: "masters",
        title: "Labour charges, categories and vehicles",
        blocks: [
          {
            type: "list",
            items: [
              "**Inventory → Labour services**: fixed labour charges you add to bills, with their SAC code and rate before GST.",
              "**Inventory → Categories & brands**: categories, brands, HSN/SAC codes with their GST rate, and vehicle makes and models (used for **Fits vehicles** on items).",
            ],
          },
          {
            type: "steps",
            items: [
              "To start your vehicle list quickly, click **Add common Indian vehicles**, tick the kinds you deal in (cars, two-wheelers, commercial…) and click **Add**. Vehicles you already have are skipped.",
              "To bring your own list, click **Import CSV** and choose a file with the columns **Make, Model** and, if you have them, **Variant, Type, Fuel, Year from, Year to**.",
              "Open a make and edit a model to add its variant, fuel and the years it was made.",
            ],
          },
        ],
      },
      {
        id: "find-parts",
        title: "Find the right part at the counter",
        who: "Counter staff",
        blocks: [
          {
            type: "list",
            items: [
              "Type a name, SKU or **any part number** (OEM, another brand's or the old number) in the search box. Dashes and spaces don't matter.",
              "Press `Alt+V` to pick the customer's vehicle (make, then model): only parts marked as fitting it are shown. `Alt+B` picks a brand. **Clear filters** shows everything again.",
              "Each tile shows the shelf/bin (pin icon) where the part is kept.",
              "An out-of-stock part that has alternates in stock says **alternates in stock**. Click it to see them and add one to the bill.",
              "On a saved bill, **Print → Pick list (by shelf/bin)** prints its parts in rack order with a tick box for each.",
            ],
          },
          {
            type: "tip",
            text: "Set each item's shelf with **Edit levels** on the item page. The pick list puts parts without a shelf last.",
          },
        ],
      },
    ],
  },
  {
    id: "purchases",
    title: "Purchases and suppliers",
    intro:
      "Enter supplier bills so stock, cost and what you owe stay right. Pay suppliers, send goods back and order from them.",
    who: "Owner, managers, storekeepers and accountants",
    articles: [
      {
        id: "add-supplier",
        title: "Add a supplier",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Purchases → Suppliers** and click **New supplier**.",
              "Enter the name. Type the **GSTIN**: when it is valid, the **State** is filled in for you; a wrong GSTIN shows what is wrong with it.",
              "Choose **GST registration** (Regular, Composition or Not registered), **Pay bills within** (the days they give you to pay), and the contact details.",
              "Click **Save supplier**.",
            ],
          },
          {
            type: "tip",
            text: "Moving to this app with unpaid supplier bills? Open the supplier and click **Old dues** to enter what you owed them on the start date.",
          },
        ],
      },
      {
        id: "purchase-bill",
        title: "Enter a purchase bill",
        who: "Managers and storekeepers",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Purchases → Purchase bills** and click **New purchase bill**.",
              "Pick the supplier (`F7`), then type **Their bill no.** and the **Bill date** printed on their bill.",
              "Search each item (`F3`) or scan its barcode. Enter quantity, rate before GST and discount %. The last rate you paid shows under the item; a rate more than 10% higher is marked.",
              "Click **Add charge** for freight, packing or other charges on the bill. Their cost is spread over the items.",
              "Type the printed total in **Total on the supplier's bill**. A difference of up to ₹10 is taken as round-off; more than that, check the lines.",
              "Press `Ctrl+Enter` (**Post bill and add stock**), or `Ctrl+S` (**Save draft**) to finish it later.",
            ],
          },
          {
            type: "p",
            text: "Posting adds the goods to this branch's stock, updates each item's **Average cost** and **Last purchase rate**, and adds the bill to what you owe the supplier. Tax is CGST + SGST when the supplier is in your state, IGST when they are in another state.",
          },
          {
            type: "warn",
            text: "The same supplier bill number can't be entered twice in one financial year. To fix a posted bill, cancel it (open its menu, **Cancel bill**) and enter it again; a bill with goods already sent back can't be cancelled.",
          },
        ],
      },
      {
        id: "pay-supplier",
        title: "Pay a supplier",
        who: "Owner, managers and accountants",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the supplier (or the bill) and click **Pay**.",
              "Enter **Amount paid**, **Paid by** (Cash, UPI, Bank transfer or Cheque) and the UTR or cheque number.",
              "The payment clears their oldest bills first. To choose bills yourself, tick **Choose which bills this pays** and enter an amount per bill.",
              "Anything paid beyond their bills stays as an advance and is used on their next bill.",
            ],
          },
          {
            type: "p",
            text: "A payment entered by mistake, or a cheque that bounced, is undone from **Purchases → Payments** with **Reverse**. The bills it paid are due again.",
          },
        ],
      },
      {
        id: "return-to-supplier",
        title: "Send goods back (debit note)",
        who: "Managers and storekeepers",
        blocks: [
          {
            type: "steps",
            items: [
              "Open the purchase bill and click **Return goods**.",
              "Enter the quantity going back for each item and a reason, then click **Save return**.",
            ],
          },
          {
            type: "p",
            text: "A debit note (DN number) is saved, the goods leave stock, and the amount with its GST comes off what you owe on that bill. If the bill was already paid, the amount stays with the supplier as an advance. All returns are listed under **Purchases → Returns**.",
          },
        ],
      },
      {
        id: "purchase-orders",
        title: "Purchase orders",
        who: "Managers and storekeepers",
        blocks: [
          {
            type: "steps",
            items: [
              "Create an order from **Inventory → Order list** (**Create purchase order**) or with **Purchases → Orders → New purchase order**.",
              "Open the order and click **Print** or **Excel** to send it to the supplier, then **Mark as sent**.",
              "When goods arrive, click **Receive goods**. A purchase bill opens with the pending quantities; change them to what actually came and post it.",
              "Part of an order can come now and the rest later: the order shows **Partly received** until everything is in. Click **Close** to stop waiting for the rest.",
            ],
          },
        ],
      },
      {
        id: "supplier-ledger",
        title: "Supplier ledger and what you owe",
        blocks: [
          {
            type: "p",
            text: "Open a supplier to see their ledger: old dues, bills, returns and payments with a running balance. Choose dates and branch, then **Print**, **Excel** or **CSV** to send it to them.",
          },
          {
            type: "p",
            text: "**Reports → Supplier dues** shows what you owe every supplier, split by how late it is.",
          },
        ],
      },
      {
        id: "cost",
        title: "Cost and profit",
        who: 'Roles with "See cost, average cost and profit"',
        blocks: [
          {
            type: "p",
            text: "Each item keeps an **Average cost**, worked out from the purchase bills you post (freight included; GST left out when you can claim it). Sales, stock value and the **Sales profit** report use it. Before an item's first purchase bill, the **Purchase price** typed on the item is used.",
          },
          {
            type: "p",
            text: "Counter staff don't see cost, margin or profit anywhere. The owner can give or take away this permission under **Settings → Roles**.",
          },
        ],
      },
    ],
  },
  {
    id: "reports",
    title: "Reports and GST",
    intro: "Sales, dues, stock and GST returns for any period, ready to download.",
    who: "Owner, managers and accountants",
    articles: [
      {
        id: "report-list",
        title: "Which report to use",
        blocks: [
          {
            type: "table",
            head: ["Report", "Shows"],
            rows: [
              ["Sales register", "Bills in the period, or totals by day, customer, item, category or payment mode"],
              ["Day book", "Every bill, receipt, refund and credit note in order"],
              ["Shift report", "Each shift's sales, expected and counted cash, and the difference"],
              ["Receivables ageing", "What each customer owes today, by how late it is"],
              ["GSTR-1", "B2B, B2C, credit notes and HSN summary for filing"],
              [
                "GSTR-3B summary",
                "Tax on sales after credit notes, GST you can claim on purchases (ITC) and the net tax to pay",
              ],
              ["HSN / SAC summary", "Quantity, value and tax per HSN/SAC code"],
              ["Stock valuation", "Stock value at purchase and sale price, and days since last sale"],
              ["Stock movement", "Opening, in, out and closing stock per item"],
              ["Sales profit", "Sales, cost and profit by bill, item, category or day (needs cost permission)"],
              ["Purchase register", "Supplier bills by bill, supplier, item or day"],
              ["Supplier dues", "What you owe each supplier today, by how late it is"],
              ["Input tax credit (ITC)", "GST on purchases you can claim, by rate, less returns"],
              [
                "Dead stock",
                "Parts on the shelf with no sale for 90 days, 180 days or a year, and the money stuck in them (needs cost permission)",
              ],
            ],
          },
        ],
      },
      {
        id: "download",
        title: "Choose a period and download",
        blocks: [
          {
            type: "list",
            items: [
              "Pick **Today**, **Last 7 days**, **This month**, **Last month** or **This financial year**, or set your own dates (up to 366 days).",
              "Download with **CSV** or **Excel**.",
              "For GSTR-1, **Portal JSON** gives the file to upload on the GST portal. Check it with your accountant before filing.",
              "For a quick look, the **GST on sales** card on the **Dashboard** shows the tax for the chosen period, after credit notes. Click **GSTR-3B** on it to open the full report for the same days.",
            ],
          },
        ],
      },
      {
        id: "tally",
        title: "Send entries to Tally",
        blocks: [
          {
            type: "steps",
            items: [
              "On **Reports**, use the **Tally export** card: choose the dates and what to include.",
              "Create the ledgers it lists in Tally first.",
              "Click **Download XML**, then in Tally go to **Gateway → Import → Vouchers**.",
            ],
          },
        ],
      },
      {
        id: "e-invoice",
        title: "E-invoice and e-way bill",
        who: "Owner or manager",
        blocks: [
          {
            type: "p",
            text: "Shops whose yearly turnover makes e-invoicing compulsory must get an IRN (with a QR code) for every bill to a customer with a GSTIN. A GST provider must be connected for this; ask your software support.",
          },
          {
            type: "steps",
            items: [
              "Turn on **E-invoicing (IRN)** once in **Settings → Billing & tax**.",
              "Bill the customer as usual. At the POS, a customer's GSTIN is checked: a wrong GSTIN, or one that is not active on the GST portal, shows in red.",
              "Open the bill. In the **E-invoice & e-way bill** box, click **Generate e-invoice**. The IRN, Ack no. and QR code then print on the bill.",
              "If something is missing (for example the customer's PIN code or an item's HSN code), the box lists it. Fix it and click **Generate e-invoice** again.",
            ],
          },
          {
            type: "p",
            text: "**E-way bill**: needed when goods worth more than ₹50,000 travel by vehicle. Click **Add e-way bill**, fill in the transport details, then **Generate e-way bill** (after the e-invoice), or make it on the e-way bill portal and type its 12-digit number and click **Save**. It prints on the bill.",
          },
          {
            type: "warn",
            text: "**Cancel e-invoice** works only within 24 hours, and a new e-invoice can't be made for the same bill number. A bill with an e-invoice can't be cancelled until its e-invoice is cancelled; after 24 hours, issue a credit note instead.",
          },
          {
            type: "tip",
            text: "A **Test only** label means the test provider made it: it is not registered on the GST portal and is not valid for filing.",
          },
        ],
      },
    ],
  },
  {
    id: "settings",
    title: "Staff, roles and settings",
    intro: "Who can do what, bill numbers, and how bills print.",
    who: "Shop owner",
    articles: [
      {
        id: "users",
        title: "Add staff",
        blocks: [
          {
            type: "steps",
            items: [
              "Open **Settings → Users → New user**.",
              "Enter their name, **Mobile number** (they log in with it) and a **Temporary password**. Add an email so they can reset their own password.",
              "Choose a **Role** and the **Branches** they work in.",
            ],
          },
          {
            type: "p",
            text: "Forgot their password? Use **Set new password** in the user's menu. Someone leaving? **Deactivate** them; they are signed out at once.",
          },
        ],
      },
      {
        id: "roles",
        title: "Staff and roles",
        blocks: [
          {
            type: "table",
            head: ["Role", "Can do"],
            rows: [
              ["Owner", "Everything, in every branch"],
              [
                "Branch manager",
                "Billing, cancel bills and credit notes, approve discounts and dues, customers and old dues, stock and approvals, reports, audit log",
              ],
              ["Counter", "Billing, invoices and payments, customers, view stock"],
              ["Storekeeper", "Items, stock adjustments and transfers"],
              ["Accountant", "Dashboard, invoices and payments, view customers, reports"],
            ],
          },
          {
            type: "p",
            text: "In **Settings → Roles & permissions** you can change what each role may do, or create your own role.",
          },
        ],
      },
      {
        id: "billing-settings",
        title: "Billing & tax settings",
        blocks: [
          {
            type: "list",
            items: [
              "**Bill paper size**: A4, A5, 80 mm or 58 mm, used everywhere bills print.",
              "**Terms**, **Footer** and **Signature label** printed on bills.",
              "**Max discount without approval** (default 5%) and the **Default payment mode** at the POS.",
              "**Allow negative stock**.",
              "**Adjustment approval limit** for stock corrections.",
              "**E-invoicing (IRN)**: shows **Generate e-invoice** on bills to customers with a GSTIN.",
            ],
          },
        ],
      },
      {
        id: "numbers",
        title: "Bill numbers",
        blocks: [
          {
            type: "p",
            text: "**Settings → Number series** sets the prefix and digits for invoices (INV), credit notes (CN), adjustments, transfers and old dues, per branch. Numbers restart every financial year (April–March) and never skip. A series that is in use is locked until the next year. GST needs invoice and credit note numbers that never repeat, so each branch gets its own prefix: the first branch keeps INV and CN, and a newer branch gets the prefix plus its code's letters (for example INVBR). Two branches can't use the same invoice or credit note prefix.",
          },
        ],
      },
      {
        id: "audit",
        title: "Who changed what",
        blocks: [
          {
            type: "p",
            text: "**Settings → Audit log** lists sign-ins and changes to users, roles, branches, settings and customers, with who did it and when. Click **Changes** to see before and after.",
          },
        ],
      },
    ],
  },
  {
    id: "account",
    title: "Your account",
    intro: "Your profile and password.",
    articles: [
      {
        id: "password",
        title: "Change or reset your password",
        blocks: [
          {
            type: "list",
            items: [
              "Change it: click your initials → **My profile** → **Change password**. You are signed out on every device and log in again.",
              "Forgot it: on the login page click **Forgot password?** and enter your mobile number or email. The link in the email works for 30 minutes.",
              "No email on your account? Ask the owner to set a new password from **Settings → Users**.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "troubleshooting",
    title: "Common messages",
    intro: "What a message means and what to do.",
    articles: [
      {
        id: "messages",
        title: "Messages you may see",
        blocks: [
          {
            type: "table",
            head: ["Message", "What to do"],
            rows: [
              [
                "Your shop is waiting for approval",
                "Your registration is being checked. You'll get an email when it's active.",
              ],
              [
                "Too many attempts. Please try again in N minute(s).",
                "Too many wrong passwords. Wait for the time shown, or ask the owner to set a new password.",
              ],
              ["Open a shift to start billing", "Count the drawer and click Open shift."],
              ["Pay later is greyed out", "Add the customer to the bill first (F7)."],
              [
                "Manager approval needed",
                "The discount or dues are above the limit. Ask a manager to sign in on the box.",
              ],
              ["Only N available", "Not enough stock in this branch. Check the item's stock, or ask a manager."],
              [
                "This invoice has credit notes, so it can't be cancelled",
                "Return the remaining items with another credit note.",
              ],
              ["Adjustment awaiting approval", "It is worth more than the approval limit. A manager must approve it."],
              [
                "Something went wrong on this screen",
                "Click Try again. If it keeps happening, tell your administrator what you were doing.",
              ],
            ],
          },
        ],
      },
    ],
  },
];
