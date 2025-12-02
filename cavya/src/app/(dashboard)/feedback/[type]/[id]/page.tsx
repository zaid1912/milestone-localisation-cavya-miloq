"use client";

import type React from "react";

import { use, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Star } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { saveStyleguideFeedback } from "@/app/services/styleguide.service";
import { useUser } from "@/contexts/UserContext";
import { saveGlossaryFeedback } from "@/app/services/glossary.service";
import { saveAnalyserFeedback } from "@/app/services/analyser.service";
import { useRouter } from "next/navigation";
export default function FeedbackPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = use(params);

  const router = useRouter();
  const [rating, setRating] = useState<number>(0);
  const [hoveredRating, setHoveredRating] = useState<number>(0);
  const [feedback, setFeedback] = useState<string>("");
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
  const { user } = useUser();
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Here you would typically send the data to your backend
    // style guide
    if (!user) return;
    if (Number(type) === 1) {
      await saveStyleguideFeedback({
        user_id: user!.id,
        style_guide_id: id,
        rating,
        feedback,
      });
    } else if (Number(type) === 2) {
      // glossary
      await saveGlossaryFeedback({
        user_id: user!.id,
        glossary_id: id,
        rating,
        feedback,
      });
    } else if (Number(type) === 3) {
      // analyser
      await saveAnalyserFeedback({
        user_id: user!.id,
        analyser_id: id,
        rating,
        feedback,
      });
    } else return;
    setIsSubmitted(true);
  };

  return (
    <div className="container mx-auto py-10 max-w-2xl">
      <AnimatePresence mode="wait">
        {isSubmitted ? (
          <motion.div
            key="thank-you"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.5 }}
          >
            <Card className="w-full">
              <CardHeader className="text-center">
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.4 }}
                >
                  <CardTitle className="text-2xl">
                    Thank You for Your Feedback!
                  </CardTitle>
                  <CardDescription>
                    We appreciate you taking the time to share your thoughts
                    with us.
                  </CardDescription>
                </motion.div>
              </CardHeader>
              <CardContent className="text-center py-6">
                <motion.div
                  className="flex justify-center mb-6"
                  initial={{ scale: 0.8 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.3, duration: 0.5, type: "spring" }}
                >
                  {Array.from({ length: 5 }).map((_, i) => (
                    <motion.div
                      key={i}
                      initial={{ rotate: -10, opacity: 0 }}
                      animate={{ rotate: 0, opacity: 1 }}
                      transition={{ delay: 0.3 + i * 0.1, duration: 0.4 }}
                    >
                      <Star
                        className={`h-10 w-10 ${
                          i < rating
                            ? "fill-yellow-400 text-yellow-400"
                            : "text-gray-300"
                        }`}
                      />
                    </motion.div>
                  ))}
                </motion.div>
                <motion.p
                  className="text-lg mb-4"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.6, duration: 0.4 }}
                >
                  Your rating: {rating} out of 5
                </motion.p>
                {feedback && (
                  <motion.div
                    className="mt-4 p-4 bg-gray-50 rounded-md text-left"
                    initial={{ opacity: 0, height: "auto" }}
                    animate={{ opacity: 1, height: "auto" }}
                    transition={{ delay: 0.2, duration: 0.5 }}
                  >
                    <p className="font-medium mb-2">Your feedback:</p>
                    <p className="text-gray-700">{feedback}</p>
                  </motion.div>
                )}
              </CardContent>
              <CardFooter className="flex justify-center">
                <motion.div
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  className="w-"
                >
                  <Button
                    onClick={() => {
                      if (type === "1") {
                        router.push("/style-guide");
                      } else if (type === "2") {
                        router.push("/glossary");
                      } else if (type === "3") {
                        router.push("/analyser");
                      }
                    }}
                  >
                    Continue
                  </Button>
                </motion.div>
              </CardFooter>
            </Card>
          </motion.div>
        ) : (
          <motion.div
            key="feedback-form"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.5 }}
          >
            <Card className="w-full shadow-lg">
              <form onSubmit={handleSubmit}>
                <CardHeader>
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2, duration: 0.4 }}
                  >
                    <CardTitle className="text-2xl text-center">
                      Feedback Form
                    </CardTitle>
                    <CardDescription className="text-center">
                      Please rate your experience and provide any additional
                      feedback
                    </CardDescription>
                  </motion.div>
                </CardHeader>
                <CardContent className="space-y-6">
                  <motion.div
                    className="space-y-4"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.3, duration: 0.4 }}
                  >
                    <label className="block text-lg font-medium">
                      How would you rate your experience?
                    </label>
                    <div className="flex justify-center">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <motion.div
                          key={i}
                          whileHover={{ scale: 1.2 }}
                          whileTap={{ scale: 0.9 }}
                          transition={{
                            type: "spring",
                            stiffness: 400,
                            damping: 17,
                          }}
                        >
                          <Star
                            className={`h-10 w-10 cursor-pointer transition-all ${
                              i < (hoveredRating || rating)
                                ? "fill-yellow-400 text-yellow-400"
                                : "text-gray-300"
                            }`}
                            onClick={() => setRating(i + 1)}
                            onMouseEnter={() => setHoveredRating(i + 1)}
                            onMouseLeave={() => setHoveredRating(0)}
                          />
                        </motion.div>
                      ))}
                    </div>
                    <motion.p
                      className="text-center text-sm"
                      animate={{
                        scale: rating > 0 ? [1, 1.1, 1] : 1,
                        color: rating > 0 ? "#3a385c" : "#6B7280",
                      }}
                      transition={{ duration: 0.3 }}
                    >
                      {rating > 0
                        ? `You selected: ${rating} out of 5`
                        : "Select a rating"}
                    </motion.p>
                  </motion.div>

                  <motion.div
                    className="space-y-2"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4, duration: 0.4 }}
                  >
                    <label
                      htmlFor="feedback"
                      className="block text-lg font-medium"
                    >
                      Additional Feedback
                    </label>
                    <motion.div
                      whileFocus={{ scale: 1.01 }}
                      transition={{
                        type: "spring",
                        stiffness: 400,
                        damping: 10,
                      }}
                    >
                      <Textarea
                        id="feedback"
                        placeholder="Please share your thoughts, suggestions, or concerns..."
                        className="min-h-32 bg-blue-50 transition-all duration-300 focus:shadow-md"
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                      />
                    </motion.div>
                  </motion.div>
                </CardContent>
                <CardFooter className="flex justify-center">
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.5, duration: 0.4 }}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                  >
                    <Button
                      type="submit"
                      disabled={rating === 0}
                      className="transition-all hover:brightness-125"
                    >
                      Submit Feedback
                    </Button>
                  </motion.div>
                </CardFooter>
              </form>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
