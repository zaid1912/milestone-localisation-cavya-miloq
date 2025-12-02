interface FormattedTextProps {
  text: string;
}

export function FormattedText({ text }: FormattedTextProps) {
  if (!text) return null;

  // Process the text to handle both regular tags and document type tags
  // We'll split by all opening tags first
  const parts = text.split(/(<[A-Za-z0-9_]+>)/g);

  const result = [];
  let currentIndex = 0;
  let inTag = false;
  let currentTag = "";

  for (const part of parts) {
    if (part.match(/<[A-Za-z0-9_]+>/)) {
      // This is an opening tag
      const tagName = part.slice(1, -1);

      // Check if it's a document type tag (all uppercase with underscores)
      if (tagName.match(/^[A-Z0-9_]+$/)) {
        inTag = true;
        currentTag = tagName;
        result.push(
          <strong key={currentIndex++} className="font-semibold text-primary">
            {part}
          </strong>
        );
      } else {
        // Regular tag like <term>
        inTag = true;
        currentTag = tagName;
        result.push(
          <strong key={currentIndex++} className="font-semibold text-primary">
            {part}
          </strong>
        );
      }
    } else if (inTag && part.includes(`</${currentTag}>`)) {
      // This part contains a closing tag
      const [content, closingTag] = part.split(`</${currentTag}>`);

      // Add the content
      result.push(<span key={currentIndex++}>{content}</span>);

      // Add the closing tag
      result.push(
        <strong key={currentIndex++} className="font-semibold text-primary">
          {`</${currentTag}>`}
        </strong>
      );

      // Add any text after the closing tag
      if (closingTag) {
        result.push(<span key={currentIndex++}>{closingTag}</span>);
      }

      inTag = false;
      currentTag = "";
    } else {
      // Regular text
      result.push(<span key={currentIndex++}>{part}</span>);
    }
  }

  return <>{result}</>;
}
