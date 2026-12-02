import type { TourStep } from "./PageTour";

/** First-visit tips for each page. Targets are `data-tour` names; missing ones are skipped. */
export const TOURS: Record<string, TourStep[]> = {
  "customer-home": [
    { title: "Welcome to Waterdrop 👋", text: "A quick 30-second tour. Tap Next to see how to keep water at home without running out." },
    { target: "places", title: "All your places", text: "Each home or branch has its own card: cans left, when water runs out, today's use and a refill button." },
    { target: "stock", title: "Cans you have now", text: "The water drop shows how many full cans are left and the day your water is likely to run out." },
    { target: "refill", title: "Ask for water", text: "When cans get low, tap here to send a refill request. Your supplier gets it straight away." },
    { target: "used", title: "Cans used today", text: "Pick how many cans you used and tap Confirm. This makes the run-out date more accurate." },
    { target: "summary", title: "Orders and bill", text: "See your latest order and what you owe. Tap a card for details." },
    { target: "tabs", title: "Move around", text: "Home, Orders, Usage, Bills and Settings are always here at the bottom." },
    { target: "profile", title: "Your QR and profile", text: "Tap your photo to show your QR to the delivery person. Add a photo in Settings." },
    { title: "Need help later?", text: "Settings → App guide & demo video shows every page with pictures and a short video." },
  ],
  "customer-order": [
    { target: "order-branch", title: "Which place?", text: "If you have more than one home or branch, choose where the water should go." },
    { target: "order-qty", title: "No counting needed", text: "Your supplier brings your usual number of cans. Add bottle cases below if you need them." },
    { target: "order-date", title: "Delivery day", text: "Today is filled in. Change it if you want water on another day." },
    { target: "order-send", title: "Send", text: "You'll see the place, address and date once more before it is sent." },
  ],
  "customer-bills": [
    { title: "Your bills", text: "A bill is made every month. Tap a bill to see each delivery, the price and what you need to pay." },
    { target: "pay", title: "Pay", text: "Pay by UPI and share the reference. Your supplier confirms it and your balance updates." },
  ],
  "customer-usage": [
    { title: "Water usage", text: "See how many cans you used each day. Correct any day by tapping it. Better entries mean better reminders." },
  ],
  "customer-settings": [
    { target: "photo", title: "Your photo", text: "Tap the circle to add your photo. Your supplier will see it." },
    { title: "Everything in one list", text: "Tap any line to see or change it: cans per week, minimum cans, address, map location and alerts." },
  ],
  "supplier-orders": [
    { title: "Your orders", text: "Customers who are almost out of water come first, then first come, first served." },
    { target: "duty", title: "On duty", text: "Turn this on when you start delivering. You get orders near you." },
    { target: "order-tabs", title: "Open, pending, completed", text: "Switch between new orders, ones in progress and delivered ones." },
    { target: "scan", title: "Scan to deliver", text: "At the customer's place, scan their QR sticker. Then enter full cans given and empty cans taken back." },
    { target: "menu", title: "All pages", text: "Customers, route, map, bills, reports and settings are in the menu." },
    { target: "profile", title: "Your QR", text: "Tap your photo to show your QR. New customers scan it to join you." },
    { title: "Need help later?", text: "My profile → App guide & demo video shows every page with pictures and a short video." },
  ],
  "supplier-customers": [
    { title: "Your customers", text: "Each card shows cans left, when they run out, cans of yours with them and money due." },
    { target: "add-customer", title: "Add a customer", text: "Add someone without the app, or share an invite link / QR so they join themselves." },
    { target: "customer-search", title: "Find quickly", text: "Search by name, phone or area." },
  ],
  "supplier-dashboard": [
    { title: "Today at a glance", text: "Orders waiting, deliveries due, customers running low and money to collect are all here." },
  ],
};
