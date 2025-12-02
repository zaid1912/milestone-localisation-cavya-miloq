import { Star } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

interface RatingComponentProps {
  rating: number;
  comment: string;
  onChange: (rating: number, comment: string) => void;
  onSubmit: () => void;
}

const RatingComponent: React.FC<RatingComponentProps> = ({
  rating,
  comment,
  onChange,
  onSubmit,
}) => {
  return (
    <div className="p-4 border rounded-lg shadow-md max-w-full">
      <h3 className="text-lg font-semibold">Rate the Output</h3>

      <div className="flex space-x-2 my-3">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            onClick={() => onChange(star, comment)}
            className={`p-1 ${
              rating >= star ? "text-yellow-500" : "text-gray-400"
            }`}
          >
            <Star className="w-6 h-6" />
          </button>
        ))}
      </div>

      <p className="text-sm font-medium">Additional Text:</p>

      <Textarea
        placeholder="Write your feedback..."
        value={comment}
        onChange={(e) => onChange(rating, e.target.value)}
        className="mt-2"
      />

      <Button onClick={onSubmit} className="mt-4">
        Submit Feedback
      </Button>
    </div>
  );
};

export default RatingComponent;
