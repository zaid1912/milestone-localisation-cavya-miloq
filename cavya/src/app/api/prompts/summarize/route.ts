import { generateCompletion } from "@/lib/sharedBackendFunctions";
import { getActiveModel } from "@/utils/modelLoader";
import { NextResponse } from "next/server";
import { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const MODEL = await getActiveModel();
    const { long_description } = await request.json();
    if (!long_description) {
      return NextResponse.json(
        { error: "Long description is required." },
        { status: 400 }
      );
    }

    const concisePrompt = await generateCompletion(
      MODEL.keyname,
      2000,
      [
        {
          role: "user",
          content: `Summarize the following long description into a concise, clear prompt:\n\n${long_description}`,
        },
      ],
      MODEL.temperature,
      "Summarize the following long description into a concise, clear prompt. DO NOT USE MORE THAN 300 words"
    );

    const summarizedPrompt = concisePrompt?.content
      .map((block) => ("text" in block ? block.text : ""))
      .join("\n");

    return NextResponse.json({ summarizedPrompt });
  } catch (error) {
    console.error("Error summarizing prompt:", error);
    return NextResponse.json(
      { error: "Failed to summarize prompt." },
      { status: 500 }
    );
  }
}
