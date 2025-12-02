export async function saveIP(formData: FormData) {
  try {
    const formDataExtracted = {
      email: formData.get("email") as string,
      password: formData.get("password") as string,
    };
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(formDataExtracted),
    });

    const data = await response.json();

    if (!response.ok) {
      return { error: data.error || "Login failed" };
    }

    return data;
  } catch (error) {
    console.error("Login error:", error);
    return { error: "Something went wrong" };
  }
}
