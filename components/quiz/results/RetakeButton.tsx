"use client";

import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { clearQuizProgress } from "@/components/quiz/progress-storage";

/**
 * Secondary Button `Retake`: clears the quiz's saved progress (the same key and helper the quiz
 * flow uses) and opens the quiz intro.
 */
export function RetakeButton() {
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      icon={RotateCcw}
      onClick={() => {
        clearQuizProgress();
        router.push("/quiz");
      }}
    >
      Retake
    </Button>
  );
}
