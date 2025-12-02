import { Payment, User } from "@/types/user-dashboard.types";

// Function to generate a random date within the last year
function randomDate() {
  const now = new Date();
  const pastYear = new Date(now);
  pastYear.setFullYear(now.getFullYear() - 1);

  return new Date(
    pastYear.getTime() + Math.random() * (now.getTime() - pastYear.getTime())
  )
    .toISOString()
    .split("T")[0];
}

// Function to generate random payment history
function generatePaymentHistory(isPaid: boolean): Payment[] {
  if (!isPaid) return [];

  const count = Math.floor(Math.random() * 5) + 1;
  const payments: Payment[] = [];

  for (let i = 0; i < count; i++) {
    const amount = Math.floor(Math.random() * 100) + 10;
    payments.push({
      date: randomDate(),
      amount,
      description: `Payment for ${
        ["Premium Plan", "Additional Credits", "Feature Upgrade"][
          Math.floor(Math.random() * 3)
        ]
      }`,
    });
  }

  return payments.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

// Function to generate random IP address
function randomIP() {
  return `${Math.floor(Math.random() * 255)}.${Math.floor(
    Math.random() * 255
  )}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
}

// Function to generate mock user data
export function generateUsers(count: number): User[] {
  const users: User[] = [];
  const firstNames = [
    "John",
    "Jane",
    "Michael",
    "Emily",
    "David",
    "Sarah",
    "Robert",
    "Lisa",
    "William",
    "Emma",
    "James",
    "Olivia",
    "Daniel",
    "Sophia",
    "Matthew",
    "Ava",
    "Joseph",
    "Isabella",
    "Andrew",
    "Mia",
  ];
  const lastNames = [
    "Smith",
    "Johnson",
    "Williams",
    "Brown",
    "Jones",
    "Miller",
    "Davis",
    "Garcia",
    "Rodriguez",
    "Wilson",
    "Martinez",
    "Anderson",
    "Taylor",
    "Thomas",
    "Hernandez",
    "Moore",
    "Martin",
    "Jackson",
    "Thompson",
    "White",
  ];
  const providers = ["google", "github", "email"];

  for (let i = 0; i < count; i++) {
    const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
    const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
    const isPaid = Math.random() > 0.5;
    const amountSpent = isPaid ? Math.floor(Math.random() * 500) : 0;
    const paymentHistory = generatePaymentHistory(isPaid);

    users.push({
      id: `user-${i + 1}`,
      first_name: `${firstName}`,
      last_name: lastName,
      email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.com`,
      credits: Math.floor(Math.random() * 1000),
      ip: Math.random() > 0.2 ? randomIP() : undefined,
      status: isPaid ? "paid" : "free",
      signUpDate: randomDate(),
      emailVerified: Math.random() > 0.3,
      authProvider: providers[Math.floor(Math.random() * providers.length)],
      amountSpent,
      marketingEnabled: Math.random() > 0.4,
      paymentHistory,
    });
  }

  return users;
}
