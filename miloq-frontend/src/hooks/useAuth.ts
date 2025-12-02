import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authApi, LoginData, SignupData, SignupWithInvitationData } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { toast } from "@/hooks/use-toast";

export const useLogin = () => {
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);

  return useMutation({
    mutationFn: (data: LoginData) => authApi.login(data),
    onSuccess: (response) => {
      const { accessToken, user } = response.data;

      // Store token
      localStorage.setItem("auth-token", accessToken);

      // Update auth store
      setAuth(user, accessToken);

      // Invalidate queries that might depend on auth
      queryClient.invalidateQueries();

      toast({
        title: "Welcome back!",
        description: "You have been successfully logged in.",
      });
    },
    onError: (error: any) => {
      console.error("Login error:", error);
      let message = "Invalid credentials";

      if (error.response?.data) {
        // Handle different error response formats
        if (typeof error.response.data === "string") {
          message = error.response.data;
        } else if (error.response.data.message) {
          message = error.response.data.message;
        } else if (error.response.data.error) {
          message = error.response.data.error;
        } else if (Array.isArray(error.response.data.message)) {
          // Handle validation errors array
          message = error.response.data.message.join(", ");
        }
      } else if (error.message) {
        message = error.message;
      }

      toast({
        title: "Login failed",
        description: message,
        variant: "destructive",
      });
    },
    // Prevent automatic retries on error
    retry: false,
  });
};

export const useSignup = () => {
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);

  return useMutation({
    mutationFn: (data: SignupData) => authApi.signup(data),
    onSuccess: (response) => {
      const { accessToken, user } = response.data;

      // Store token
      localStorage.setItem("auth-token", accessToken);

      // Update auth store
      setAuth(user, accessToken);

      // Invalidate queries that might depend on auth
      queryClient.invalidateQueries();

      toast({
        title: "Account created!",
        description:
          "Welcome to Miloq AI. You have been automatically signed in.",
      });
    },
    onError: (error: any) => {
      console.error("Signup error:", error);
      let message = "Failed to create account";

      if (error.response?.data) {
        // Handle different error response formats
        if (typeof error.response.data === "string") {
          message = error.response.data;
        } else if (error.response.data.message) {
          message = error.response.data.message;
        } else if (error.response.data.error) {
          message = error.response.data.error;
        } else if (Array.isArray(error.response.data.message)) {
          // Handle validation errors array
          message = error.response.data.message.join(", ");
        }
      } else if (error.message) {
        message = error.message;
      }

      toast({
        title: "Signup failed",
        description: message,
        variant: "destructive",
      });
    },
    // Prevent automatic retries on error
    retry: false,
  });
};

export const useSignupWithInvitation = () => {
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);

  return useMutation({
    mutationFn: (data: SignupWithInvitationData) => authApi.signupWithInvitation(data),
    onSuccess: (response) => {
      const { accessToken, user } = response.data;

      // Store token
      localStorage.setItem("auth-token", accessToken);

      // Update auth store
      setAuth(user, accessToken);

      // Invalidate queries that might depend on auth
      queryClient.invalidateQueries();

      toast({
        title: "Account created!",
        description:
          "Welcome to Miloq AI. You have been successfully signed up.",
      });
    },
    onError: (error: any) => {
      console.error("Signup with invitation error:", error);
      let message = "Failed to create account";

      if (error.response?.data) {
        if (typeof error.response.data === "string") {
          message = error.response.data;
        } else if (error.response.data.message) {
          message = error.response.data.message;
        } else if (error.response.data.error) {
          message = error.response.data.error;
        } else if (Array.isArray(error.response.data.message)) {
          message = error.response.data.message.join(", ");
        }
      } else if (error.message) {
        message = error.message;
      }

      toast({
        title: "Signup failed",
        description: message,
        variant: "destructive",
      });
    },
    // Prevent automatic retries on error
    retry: false,
  });
};
