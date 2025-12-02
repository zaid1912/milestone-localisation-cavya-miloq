import { FormattedText } from "./FormattedText";

interface PromptTextProps {
  text: string;
}

export function PromptText({ text }: PromptTextProps) {
  // Split the text by ${} pattern and wrap matched content in bold tags
  const parts = text.split(/(\$\{[^}]+\})/);

  return (
    <div className="whitespace-pre-wrap">
      {parts.map((part, index) => {
        if (part.startsWith("${") && part.endsWith("}")) {
          // Extract content between ${ and }
          const content = part.slice(2, -1);
          return (
            <strong key={index} className="font-semibold text-primary">
              {content}
            </strong>
          );
        }
        return (
          <span key={index}>
            <FormattedText text={part} />
          </span>
        );
      })}
    </div>
  );
}
