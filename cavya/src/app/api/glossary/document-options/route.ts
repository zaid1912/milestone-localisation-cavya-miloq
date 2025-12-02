import { withAdminAuth } from "@/utils/auth";
import { createAdminClient } from "@/utils/supabase/admin";
import { NextResponse } from "next/server";
import { NextRequest } from "next/server";

// GET: Fetch all document options
export async function GET() {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("glossary_doc_types")
    .select("glossary_document_id, display_label, value,description")
    .order("display_label", { ascending: true });
  if (error) {
    console.error("Error fetching document options:", error);
    return NextResponse.json(
      { error: "Failed to fetch document options" },
      { status: 500 }
    );
  }

  return NextResponse.json(data, { status: 200 });
}

// POST: Insert a new document option
export async function POST(req: NextRequest) {
  return withAdminAuth(req, async (req: NextRequest) => {
    const supabase = await createAdminClient();
    const { display_label, value, description } = await req.json();

    if (!display_label || !value || !description) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("glossary_doc_types")
      .insert([{ display_label, value, description }])
      .select();

    if (error) {
      console.error("Error inserting document option:", error);
      return NextResponse.json(
        { error: "Failed to add document option" },
        { status: 500 }
      );
    }

    return NextResponse.json(data[0], { status: 201 });
  });
}

// PUT: Update an existing document option
export async function PUT(req: NextRequest) {
  return withAdminAuth(req, async (req: NextRequest) => {
    const supabase = await createAdminClient();
    const { glossary_document_id, display_label, value, description } =
      await req.json();

    if (!glossary_document_id || !display_label || !value || !description) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("glossary_doc_types")
      .update({ display_label, value, description })
      .eq("glossary_document_id", glossary_document_id)
      .select();

    if (error) {
      console.error("Error updating document option:", error);
      return NextResponse.json(
        { error: "Failed to update document option" },
        { status: 500 }
      );
    }
    return NextResponse.json(data[0], { status: 200 });
  });
}

// DELETE: Delete a document option
export async function DELETE(req: NextRequest) {
  return withAdminAuth(req, async (req: NextRequest) => {
    const supabase = await createAdminClient();
    const { glossary_document_id } = await req.json();

    if (!glossary_document_id) {
      return NextResponse.json(
        { error: "Missing glossary_document_id" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("glossary_doc_types")
      .delete()
      .eq("glossary_document_id", glossary_document_id)
      .select();

    if (error) {
      console.error("Error deleting document option:", error);
      return NextResponse.json(
        { error: "Failed to delete document option" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { message: "Deleted successfully", data },
      { status: 200 }
    );
  });
}
