import StyleGuideForm from "@/components/forms/StyleGuideForm";

export default function StyleGuidePage() {
    return (
        <div>
            <div className="flex mb-6 flex-col">
                <h1 className="text-2xl text-center font-bold">Style Guide Generator</h1>
                <p className="text-center text-sm font-medium">
                    Complete confidentiality guaranteed - your files are encrypted, stored privately in your account,
                    and
                    never
                    used to train AI models.
                </p>
            </div>
            <StyleGuideForm/>
        </div>
    );
}
