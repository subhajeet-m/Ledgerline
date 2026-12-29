import Heading from "@/components/Heading";
import SubHeading from "@/components/SubHeading";
import TransferForm from "@/components/TransferForm";
import { getDemoShop } from "@/lib/demoShop";

export default async function TransferPage(){
    return (
        <div className="mx-auto max-w-md space-y-6">
            <div>
                <Heading title="Send money" />
                <SubHeading subheading="Send money to another Ledgerline user by email. This is demo money."/>
            </div>
            <TransferForm demoShop={await getDemoShop()} />
        </div>
    );
}
